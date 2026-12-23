// 离屏真实 Win32 窗口测试：验证浮层落位、悬停/按下状态、点击切换置顶、拖动隐藏及退出恢复。
use super::*;
use crate::{
    multi_caption_pin_proc::WM_MOUSELEAVE,
    multi_caption_pin_store::OVERLAYS,
    multi_caption_pin_theme::PinInteraction,
    multi_caption_pin_zorder::is_topmost,
    multi_caption_watch::{
        overlay_for,
        tests::{Fixture, wait_for},
        untrack_sync,
    },
};
use windows_sys::Win32::{
    Foundation::{LPARAM, RECT},
    UI::WindowsAndMessaging::{
        GetWindowRect, IsWindow, IsWindowVisible, MA_ACTIVATE, MA_NOACTIVATE, SW_SHOWNOACTIVATE,
        SendMessageW, ShowWindow, WM_CAPTURECHANGED, WM_LBUTTONDOWN, WM_LBUTTONUP,
        WM_MOUSEACTIVATE, WM_MOUSEMOVE, WM_RBUTTONDOWN,
    },
};

/// 打包客户区坐标 (x, y) 为 Win32 鼠标消息 LPARAM。
fn pack_lparam(x: i32, y: i32) -> LPARAM {
    ((y as u16 as usize) << 16 | (x as u16 as usize)) as LPARAM
}

#[test]
fn creates_overlay_flush_left_handles_hover_press_click_topmost_and_drag_hide() {
    let fixture = Fixture::new();
    let pid = std::process::id();
    // 1. 首次同步应隐藏原游戏图钉并创建零间隙紧贴最小化左侧的自绘浮层。
    assert_eq!(sync_owner(fixture.owner, pid).unwrap(), AlignOutcome::Moved);
    wait_for(|| unsafe { IsWindowVisible(fixture.pin) == 0 });
    let overlay = overlay_hwnd_for(fixture.owner as usize).unwrap() as HWND;
    assert_ne!(unsafe { IsWindowVisible(overlay) }, 0);
    let geom = query_owner_geometry(fixture.owner).unwrap();
    let expected = overlay_rect(
        &geom.outer,
        geom.visible.as_ref(),
        geom.buttons.as_ref(),
        geom.minimize.as_ref(),
    )
    .unwrap();
    let mut actual = RECT::default();
    assert_ne!(unsafe { GetWindowRect(overlay, &mut actual) }, 0);
    assert_eq!(
        (actual.left, actual.top, actual.right, actual.bottom),
        (expected.left, expected.top, expected.right, expected.bottom)
    );

    // 2. 验证 WM_MOUSEACTIVATE 分流策略：非左键返回 MA_NOACTIVATE，失焦未置顶左键放行 MA_ACTIVATE 获取前台权。
    assert_eq!(
        unsafe { SendMessageW(overlay, WM_MOUSEACTIVATE, 0, 0) },
        MA_NOACTIVATE as isize
    );
    assert_eq!(
        unsafe {
            SendMessageW(
                overlay,
                WM_MOUSEACTIVATE,
                0,
                ((WM_RBUTTONDOWN as usize) << 16) as LPARAM,
            )
        },
        MA_NOACTIVATE as isize
    );
    assert_eq!(
        unsafe {
            SendMessageW(
                overlay,
                WM_MOUSEACTIVATE,
                0,
                ((WM_LBUTTONDOWN as usize) << 16) as LPARAM,
            )
        },
        MA_ACTIVATE as isize
    );
    let inside = pack_lparam(10, 10);
    let outside = pack_lparam(-5, -5);
    let state = || OVERLAYS.with(|m| m.borrow()[&(fixture.owner as usize)].interaction());
    unsafe { SendMessageW(overlay, WM_MOUSEMOVE, 0, inside) };
    assert_eq!(state(), PinInteraction::Hovered);
    unsafe { SendMessageW(overlay, WM_MOUSELEAVE, 0, 0) };
    assert_eq!(state(), PinInteraction::Normal);
    unsafe { SendMessageW(overlay, WM_LBUTTONDOWN, 0, inside) };
    assert_eq!(state(), PinInteraction::Pressed);
    // 按住拖出按钮外应退回常态，拖回按钮内恢复按下态；在外部松开不切换置顶。
    unsafe { SendMessageW(overlay, WM_MOUSEMOVE, 0, outside) };
    assert_eq!(state(), PinInteraction::Normal);
    unsafe { SendMessageW(overlay, WM_MOUSEMOVE, 0, inside) };
    assert_eq!(state(), PinInteraction::Pressed);
    unsafe { SendMessageW(overlay, WM_LBUTTONUP, 0, outside) };
    assert!(!is_topmost(fixture.owner));
    assert_eq!(state(), PinInteraction::Normal);
    // 按住期间被动丢失捕获（WM_CAPTURECHANGED）应复位为常态。
    unsafe { SendMessageW(overlay, WM_LBUTTONDOWN, 0, inside) };
    assert_eq!(state(), PinInteraction::Pressed);
    unsafe { SendMessageW(overlay, WM_CAPTURECHANGED, 0, 0) };
    assert_eq!(state(), PinInteraction::Normal);

    // 3. 按钮内点击切换 WS_EX_TOPMOST（关 -> 开 -> 关），释放后附带 WM_CAPTURECHANGED 仍保留悬停态。
    //    置顶态下再点左键取消置顶无需激活浮层，WM_MOUSEACTIVATE 返回 MA_NOACTIVATE。
    for expected_topmost in [true, false] {
        unsafe {
            SendMessageW(overlay, WM_LBUTTONDOWN, 0, inside);
            SendMessageW(overlay, WM_LBUTTONUP, 0, inside);
            SendMessageW(overlay, WM_CAPTURECHANGED, 0, 0);
        }
        assert_eq!(is_topmost(fixture.owner), expected_topmost);
        assert_eq!(state(), PinInteraction::Hovered);
        if expected_topmost {
            assert_eq!(
                unsafe {
                    SendMessageW(
                        overlay,
                        WM_MOUSEACTIVATE,
                        0,
                        ((WM_LBUTTONDOWN as usize) << 16) as LPARAM,
                    )
                },
                MA_NOACTIVATE as isize
            );
        }
    }

    // 4. 拖动开始立即隐藏浮层，拖动期间保持隐藏，拖动结束后立即重定位并恢复显示。
    on_drag_start(fixture.owner);
    assert_eq!(unsafe { IsWindowVisible(overlay) }, 0);
    assert_eq!(
        sync_owner(fixture.owner, pid).unwrap(),
        AlignOutcome::Aligned
    );
    assert_eq!(unsafe { IsWindowVisible(overlay) }, 0);
    on_drag_end(fixture.owner);
    assert_eq!(
        sync_owner(fixture.owner, pid).unwrap(),
        AlignOutcome::Aligned
    );
    assert_ne!(unsafe { IsWindowVisible(overlay) }, 0);

    // 5. 清理时销毁浮层并异步恢复原游戏 Win32Window0title 可见性。
    remove_owner(fixture.owner);
    assert_eq!(unsafe { IsWindow(overlay) }, 0);
    wait_for(|| unsafe { IsWindowVisible(fixture.pin) != 0 });
}

#[test]
fn background_watch_re_hides_game_pin_and_restores_it_on_untrack() {
    let fixture = Fixture::new();
    crate::multi_window_caption::track(fixture.owner);
    wait_for(|| {
        overlay_for(fixture.owner).is_some_and(|ov| unsafe { IsWindowVisible(ov) != 0 })
            && unsafe { IsWindowVisible(fixture.pin) == 0 }
    });
    let overlay = overlay_for(fixture.owner).unwrap();
    // 模拟游戏中途重新显示 Win32Window0title，后台事件订阅应自动将其再次隐藏。
    unsafe { ShowWindow(fixture.pin, SW_SHOWNOACTIVATE) };
    wait_for(|| unsafe { IsWindowVisible(fixture.pin) == 0 });
    // 解除跟踪（与 Watch::drop / 退出清理共用路径）后，浮层销毁且原游戏图钉恢复显示。
    untrack_sync(fixture.owner);
    assert_eq!(unsafe { IsWindow(overlay) }, 0);
    wait_for(|| unsafe { IsWindowVisible(fixture.pin) != 0 });
}
