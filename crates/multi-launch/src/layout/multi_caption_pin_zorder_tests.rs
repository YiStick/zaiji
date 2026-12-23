// 离屏 Win32 回归测试：验证常驻置顶浮层防主窗压底、外窗遮挡自动显隐、标题栏零闪烁与自愈。
use super::*;
use crate::{
    multi_caption_pin_store::OVERLAYS,
    multi_caption_pin_zorder::is_topmost,
    multi_caption_watch::tests::{Fixture, wait_for},
};
use windows_sys::Win32::{
    Foundation::{HWND, RECT},
    UI::WindowsAndMessaging::{
        CreateWindowExW, DestroyWindow, GW_HWNDPREV, GetWindow, GetWindowRect, HWND_TOP,
        HWND_TOPMOST, IsWindowVisible, SW_HIDE, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE,
        SWP_NOZORDER, SetWindowPos, ShowWindow, WS_EX_NOACTIVATE, WS_POPUP, WS_VISIBLE,
    },
};

/// 沿 Z 序链向上检查 candidate 是否位于 owner 上方。
fn is_above_owner(owner: HWND, candidate: HWND) -> bool {
    let mut cur = unsafe { GetWindow(owner, GW_HWNDPREV) };
    for _ in 0..128 {
        if cur.is_null() {
            return false;
        }
        if cur == candidate {
            return true;
        }
        cur = unsafe { GetWindow(cur, GW_HWNDPREV) };
    }
    false
}

/// 创建置顶测试浮窗：notify=true（SS_NOTIFY）模拟真实不透明拦截窗，false 模拟 HTTRANSPARENT 透明幽灵窗。
fn spawn_popup(x: i32, y: i32, w: i32, h: i32, notify: bool) -> HWND {
    const SS_NOTIFY: u32 = 0x0100;
    let cls: Vec<u16> = "STATIC\0".encode_utf16().collect();
    let style = WS_POPUP | WS_VISIBLE | if notify { SS_NOTIFY } else { 0 };
    let hwnd = unsafe {
        CreateWindowExW(
            WS_EX_NOACTIVATE | windows_sys::Win32::UI::WindowsAndMessaging::WS_EX_TOPMOST,
            cls.as_ptr(),
            std::ptr::null(),
            style,
            x,
            y,
            w,
            h,
            std::ptr::null_mut(),
            std::ptr::null_mut(),
            std::ptr::null_mut(),
            std::ptr::null(),
        )
    };
    assert!(!hwnd.is_null());
    hwnd
}

#[test]
fn topmost_overlay_stays_above_activated_normal_and_pinned_owner_and_hides_when_occluded() {
    let fixture = Fixture::new();
    let pid = std::process::id();
    assert_eq!(sync_owner(fixture.owner, pid).unwrap(), AlignOutcome::Moved);
    wait_for(|| unsafe { IsWindowVisible(fixture.pin) == 0 });
    let overlay = overlay_hwnd_for(fixture.owner as usize).unwrap() as HWND;
    assert!(is_topmost(overlay));

    // 1. 非置顶主窗被点击激活抬升至常规带顶后，常驻置顶浮层天然保持在其上方。
    unsafe {
        SetWindowPos(
            fixture.owner,
            HWND_TOP,
            0,
            0,
            0,
            0,
            SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE,
        );
    }
    sync_z_order(fixture.owner, overlay, false);
    assert!(is_above_owner(fixture.owner, overlay));

    // 2. 主窗自身置顶且抬升后，同带重排仍将浮层放回主窗上方。
    unsafe {
        SetWindowPos(
            fixture.owner,
            HWND_TOPMOST,
            0,
            0,
            0,
            0,
            SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE,
        );
    }
    sync_z_order(fixture.owner, overlay, false);
    assert!(is_above_owner(fixture.owner, overlay));

    // 3. 边缘轻擦（顶部 1px、右侧 2px）及全覆盖 HTTRANSPARENT 幽灵窗均不应误判为遮挡。
    let mut pin_rect = RECT::default();
    assert_ne!(unsafe { GetWindowRect(overlay, &mut pin_rect) }, 0);
    let top_graze = spawn_popup(pin_rect.left - 10, pin_rect.top - 39, 120, 40, true);
    assert_eq!(
        sync_owner(fixture.owner, pid).unwrap(),
        AlignOutcome::Aligned
    );
    assert_ne!(unsafe { IsWindowVisible(overlay) }, 0);
    unsafe {
        ShowWindow(top_graze, SW_HIDE);
        DestroyWindow(top_graze);
    }
    let side_graze = spawn_popup(pin_rect.right - 2, pin_rect.top - 4, 80, 60, true);
    assert_eq!(
        sync_owner(fixture.owner, pid).unwrap(),
        AlignOutcome::Aligned
    );
    assert_ne!(unsafe { IsWindowVisible(overlay) }, 0);
    unsafe {
        ShowWindow(side_graze, SW_HIDE);
        DestroyWindow(side_graze);
    }
    let ghost = spawn_popup(pin_rect.left - 10, pin_rect.top - 10, 120, 80, false);
    assert_eq!(
        sync_owner(fixture.owner, pid).unwrap(),
        AlignOutcome::Aligned
    );
    assert_ne!(unsafe { IsWindowVisible(overlay) }, 0);
    unsafe {
        ShowWindow(ghost, SW_HIDE);
        DestroyWindow(ghost);
    }

    // 4. 当真实不透明顶层窗口覆盖图钉核心框时自动隐藏浮层，遮挡撤离后恢复显示。
    let cover = spawn_popup(pin_rect.left - 10, pin_rect.top - 10, 120, 80, true);
    assert_eq!(
        sync_owner(fixture.owner, pid).unwrap(),
        AlignOutcome::Aligned
    );
    assert_eq!(unsafe { IsWindowVisible(overlay) }, 0);
    unsafe {
        ShowWindow(cover, SW_HIDE);
        DestroyWindow(cover);
    }
    assert_eq!(
        sync_owner(fixture.owner, pid).unwrap(),
        AlignOutcome::Aligned
    );
    assert_ne!(unsafe { IsWindowVisible(overlay) }, 0);
    remove_owner(fixture.owner);
}

#[test]
fn titlebar_click_without_move_does_not_hide_overlay_and_stale_drag_self_heals() {
    let fixture = Fixture::new();
    let pid = std::process::id();
    assert_eq!(sync_owner(fixture.owner, pid).unwrap(), AlignOutcome::Moved);
    wait_for(|| unsafe { IsWindowVisible(fixture.pin) == 0 });
    let overlay = overlay_hwnd_for(fixture.owner as usize).unwrap() as HWND;
    assert_ne!(unsafe { IsWindowVisible(overlay) }, 0);

    // 1. 单击/连点标题栏触发 MOVESIZESTART 但外框未发生位移时，浮层必须保持可见不闪烁。
    on_movesize_start(fixture.owner);
    assert_ne!(unsafe { IsWindowVisible(overlay) }, 0);
    assert!(!on_owner_location_change(fixture.owner));
    assert_ne!(unsafe { IsWindowVisible(overlay) }, 0);
    on_drag_end(fixture.owner);
    assert_ne!(unsafe { IsWindowVisible(overlay) }, 0);

    // 2. 进入 MOVESIZESTART 后一旦产生真实位移，应立即隐藏浮层避免拖动残影。
    let mut origin = RECT::default();
    assert_ne!(unsafe { GetWindowRect(fixture.owner, &mut origin) }, 0);
    on_movesize_start(fixture.owner);
    unsafe {
        SetWindowPos(
            fixture.owner,
            std::ptr::null_mut(),
            origin.left + 40,
            origin.top + 20,
            0,
            0,
            SWP_NOSIZE | SWP_NOACTIVATE | SWP_NOZORDER,
        );
    }
    assert!(on_owner_location_change(fixture.owner));
    assert_eq!(unsafe { IsWindowVisible(overlay) }, 0);

    // 3. 模拟丢弃 MOVESIZEEND 且超过宽限期：recover_stale_hidden 应通过 GUI_INMOVESIZE 判定自愈。
    OVERLAYS.with(|map| {
        if let Some(entry) = map.borrow_mut().get_mut(&(fixture.owner as usize)) {
            entry.drag.started_at =
                Some(std::time::Instant::now() - std::time::Duration::from_secs(1));
        }
    });
    let stale = recover_stale_hidden();
    assert!(stale.contains(&(fixture.owner as usize)));
    assert_eq!(
        sync_owner(fixture.owner, pid).unwrap(),
        AlignOutcome::Aligned
    );
    assert_ne!(unsafe { IsWindowVisible(overlay) }, 0);
    remove_owner(fixture.owner);
}
