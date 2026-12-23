// 复现最小化复原、原游戏图钉晚到重显及最大化/还原切换，验证自绘浮层状态与防裁切边界。
use super::{
    Request, SENDER,
    dpi_tests::visible_rect,
    overlay_for,
    tests::{Fixture, wait_for},
};
use crate::{
    multi_caption_pin_window::{remove_owner, sync_owner},
    multi_window_caption::AlignOutcome,
};
use std::{
    sync::mpsc,
    time::{Duration, Instant},
};
use windows_sys::Win32::{
    Foundation::RECT,
    UI::WindowsAndMessaging::{
        DispatchMessageW, GWL_STYLE, GetWindowLongW, GetWindowRect, IsIconic, IsWindowVisible,
        IsZoomed, MSG, PM_REMOVE, PeekMessageW, SW_MAXIMIZE, SW_MINIMIZE, SW_RESTORE,
        SW_SHOWNOACTIVATE, SWP_FRAMECHANGED, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, SWP_NOZORDER,
        SetWindowLongW, SetWindowPos, ShowWindow, TranslateMessage, WS_MAXIMIZEBOX,
    },
};

// 在 duration 内泵送当前测试线程窗口消息，模拟游戏在还原过渡期稍晚重显原图钉。
fn pump_for(duration: Duration) {
    let began = Instant::now();
    let mut message = MSG::default();
    while began.elapsed() < duration {
        // SAFETY: message 缓冲区在本次消息分发期间有效，只泵送测试夹具自身消息。
        while unsafe { PeekMessageW(&mut message, std::ptr::null_mut(), 0, 0, PM_REMOVE) } != 0 {
            unsafe {
                TranslateMessage(&message);
                DispatchMessageW(&message);
            }
        }
        std::thread::sleep(Duration::from_millis(2));
    }
}

// 登记测试主窗并同步等待后台事件线程建立钩子订阅与首帧自绘浮层。
fn track_and_wait(fixture: &Fixture) {
    crate::multi_window_caption::track(fixture.owner);
    let (sender, receiver) = mpsc::channel();
    SENDER
        .get()
        .unwrap()
        .as_ref()
        .unwrap()
        .send(Request::Ready(fixture.owner as usize, sender))
        .unwrap();
    assert!(receiver.recv_timeout(Duration::from_secs(1)).unwrap());
    wait_for(|| fixture.overlay_aligned());
}

// 验证 sync_owner 精确返回 Moved（首次隐藏原图钉）、Aligned 及 Minimized（最小化态）。
#[test]
fn sync_owner_reports_moved_aligned_and_minimized_outcomes() {
    let fixture = Fixture::new();
    let pid = std::process::id();
    // 首次同步发现并异步隐藏原游戏图钉，返回 Moved；原图钉隐藏后再次同步返回 Aligned。
    assert_eq!(sync_owner(fixture.owner, pid).unwrap(), AlignOutcome::Moved);
    wait_for(|| unsafe { IsWindowVisible(fixture.pin) == 0 });
    assert_eq!(
        sync_owner(fixture.owner, pid).unwrap(),
        AlignOutcome::Aligned
    );
    // 主窗最小化时隐藏浮层并明确返回 Minimized，避免无意义重试。
    unsafe { ShowWindow(fixture.owner, SW_MINIMIZE) };
    assert_ne!(unsafe { IsIconic(fixture.owner) }, 0);
    assert_eq!(
        sync_owner(fixture.owner, pid).unwrap(),
        AlignOutcome::Minimized
    );
    remove_owner(fixture.owner);
}

// 验证最小化复原后游戏延迟重显 Win32Window0title 时，后台事件与复查自动再次隐藏并保持浮层对齐。
#[test]
fn recovers_overlay_when_restore_shows_game_pin_late() {
    let unrelated = Fixture::new();
    let fixture = Fixture::new();
    track_and_wait(&fixture);
    assert!(overlay_for(unrelated.owner).is_none());

    // 阶段一：最小化后复原，等待超过首帧 16ms 刷新窗口再模拟游戏重显原图钉。
    unsafe { ShowWindow(fixture.owner, SW_MINIMIZE) };
    assert_ne!(unsafe { IsIconic(fixture.owner) }, 0);
    pump_for(Duration::from_millis(30));
    unsafe { ShowWindow(fixture.owner, SW_SHOWNOACTIVATE) };
    assert_eq!(unsafe { IsIconic(fixture.owner) }, 0);
    pump_for(Duration::from_millis(60));
    unsafe { ShowWindow(fixture.pin, SW_SHOWNOACTIVATE) };
    wait_for(|| fixture.overlay_aligned());

    // 阶段二：80ms 后模拟游戏再次显示原图钉，仍被事件订阅自动隐藏。
    pump_for(Duration::from_millis(80));
    unsafe { ShowWindow(fixture.pin, SW_SHOWNOACTIVATE) };
    wait_for(|| fixture.overlay_aligned());
    assert!(overlay_for(unrelated.owner).is_none());
    assert_ne!(unsafe { IsWindowVisible(unrelated.pin) }, 0);
}

// 验证启用 WS_MAXIMIZEBOX 后，最大化与还原切换均自动对齐浮层且顶部不裁切出屏。
#[test]
fn aligns_overlay_through_maximize_and_restore_without_clipping_top() {
    let fixture = Fixture::new();
    unsafe {
        let style = GetWindowLongW(fixture.owner, GWL_STYLE) as u32;
        SetWindowLongW(fixture.owner, GWL_STYLE, (style | WS_MAXIMIZEBOX) as i32);
        SetWindowPos(
            fixture.owner,
            std::ptr::null_mut(),
            0,
            0,
            0,
            0,
            SWP_FRAMECHANGED | SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE,
        );
    }
    track_and_wait(&fixture);

    // 最大化后等待自绘浮层自动更新到最大化标题栏，且顶边不低于可见顶边。
    unsafe { ShowWindow(fixture.owner, SW_MAXIMIZE) };
    assert_ne!(unsafe { IsZoomed(fixture.owner) }, 0);
    wait_for(|| fixture.overlay_aligned());
    let visible = visible_rect(fixture.owner);
    let overlay = overlay_for(fixture.owner).unwrap();
    let mut actual = RECT::default();
    assert_ne!(unsafe { GetWindowRect(overlay, &mut actual) }, 0);
    assert!(actual.top >= visible.top, "最大化态浮层顶部不应裁切出屏");
    assert!(actual.right < visible.right, "最大化态浮层应留在标题栏内");

    // 还原回常规态后验证浮层同步回到常规标题栏位置。
    unsafe { ShowWindow(fixture.owner, SW_RESTORE) };
    assert_eq!(unsafe { IsZoomed(fixture.owner) }, 0);
    wait_for(|| fixture.overlay_aligned());
}
