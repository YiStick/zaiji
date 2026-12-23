//! 针对最大化铺满可靠性的独占 Win32 回归测试：延迟截断、锁竞争、初始最大化、最小化恢复与尺寸锁切换。

use super::{
    fixture::{ControlledWindow, wait_until},
    *,
};
use crate::{
    multi_caption_watch::untrack_sync, multi_layout::DpiScope, multi_monitors,
    multi_window_operation::WindowOperation,
};
use std::time::Duration;
use windows_sys::Win32::{
    Foundation::RECT,
    UI::WindowsAndMessaging::{
        IsIconic, IsZoomed, SW_MAXIMIZE, SW_MINIMIZE, SW_RESTORE, SWP_NOACTIVATE, SWP_NOZORDER,
        SetWindowPos, ShowWindow,
    },
};

/// 模拟游戏在最大化或首次铺满后异步将窗口宽度回弹截断 128px。
fn simulate_late_clamp(hwnd: windows_sys::Win32::Foundation::HWND, work: RECT) {
    let clamped_width = (work.right - work.left - 128).max(400);
    let height = (work.bottom - work.top).max(300);
    // SAFETY: hwnd 为本测试独占创建的受控窗口，仅模拟游戏延迟改写自身宽度。
    unsafe {
        SetWindowPos(
            hwnd,
            std::ptr::null_mut(),
            work.left,
            work.top,
            clamped_width,
            height,
            SWP_NOACTIVATE | SWP_NOZORDER,
        );
    }
}

/// 验证有界观察窗在首轮未截断及首轮铺满后，均能捕获 220ms 后的延迟宽度截断并稳定铺满工作区。
#[test]
fn late_clamping_after_maximize_and_first_expand_is_caught_by_bounded_observation() {
    let _dpi = DpiScope::new().unwrap();

    // 场景 A：初始截断 -> 首轮 SWP_NOSENDCHANGING 铺满 -> 220ms 后游戏再次延迟截断。
    let win_a = ControlledWindow::new(true, false);
    let work_a = multi_monitors::work_for_window(win_a.hwnd).unwrap();
    unsafe { ShowWindow(win_a.hwnd, SW_MAXIMIZE) };
    wait_until(Duration::from_secs(1), || unsafe {
        IsZoomed(win_a.hwnd) != 0
    });
    on_maximized(win_a.hwnd);
    wait_until(Duration::from_secs(1), || {
        bounds(win_a.hwnd).is_ok_and(|actual| maximized_outer_rect(&actual, work_a).is_none())
    });
    std::thread::sleep(Duration::from_millis(220));
    simulate_late_clamp(win_a.hwnd, work_a);
    let clamped_a = bounds(win_a.hwnd).unwrap();
    assert!(
        clamped_a.visible.right < work_a.right - 50,
        "前置条件：220ms 延迟截断应实际留出右侧缝隙"
    );
    // 不再次调用 on_maximized，验证原观察线程仍在有界窗口内自动捕获并重新铺满。
    wait_until(Duration::from_secs(2), || {
        bounds(win_a.hwnd).is_ok_and(|actual| maximized_outer_rect(&actual, work_a).is_none())
    });
    assert_ne!(unsafe { IsZoomed(win_a.hwnd) }, 0);

    // 场景 B：t=40ms 首轮对齐 -> 220ms 后才出现延迟截断，验证工作线程不会提前 break 退出。
    let win_b = ControlledWindow::new(false, false);
    let work_b = multi_monitors::work_for_window(win_b.hwnd).unwrap();
    unsafe { ShowWindow(win_b.hwnd, SW_MAXIMIZE) };
    wait_until(Duration::from_secs(1), || unsafe {
        IsZoomed(win_b.hwnd) != 0
    });
    on_maximized(win_b.hwnd);
    std::thread::sleep(Duration::from_millis(220));
    simulate_late_clamp(win_b.hwnd, work_b);
    let clamped_b = bounds(win_b.hwnd).unwrap();
    assert!(
        clamped_b.visible.right < work_b.right - 50,
        "前置条件：未截断首帧后 220ms 的延迟截断应留出缝隙"
    );
    wait_until(Duration::from_secs(2), || {
        bounds(win_b.hwnd).is_ok_and(|actual| maximized_outer_rect(&actual, work_b).is_none())
    });
    assert_ne!(unsafe { IsZoomed(win_b.hwnd) }, 0);
}

/// 验证最大化初期 WindowOperation 锁被占用 100ms 时，铺满线程会重试拿锁而非直接放弃。
#[test]
fn claim_contention_during_first_100ms_retries_and_expands() {
    let win = ControlledWindow::new(true, false);
    let _dpi = DpiScope::new().unwrap();
    let work = multi_monitors::work_for_window(win.hwnd).unwrap();
    unsafe { ShowWindow(win.hwnd, SW_MAXIMIZE) };
    wait_until(Duration::from_secs(1), || unsafe {
        IsZoomed(win.hwnd) != 0
    });
    assert!(bounds(win.hwnd).unwrap().visible.right < work.right - 50);

    // 模拟尺寸锁或纵横比吸附在最大化后前 100ms 占用窗口操作锁。
    let lock = WindowOperation::claim(win.hwnd).unwrap();
    on_maximized(win.hwnd);
    std::thread::sleep(Duration::from_millis(100));
    drop(lock);

    wait_until(Duration::from_secs(2), || {
        bounds(win.hwnd).is_ok_and(|actual| maximized_outer_rect(&actual, work).is_none())
    });
    assert_ne!(unsafe { IsZoomed(win.hwnd) }, 0);
}

/// 验证对已处于最大化截断态的窗口调用 track() 时，Watch::new 会立即触发铺满扩展。
#[test]
fn already_maximized_window_expands_when_tracked() {
    let win = ControlledWindow::new(true, false);
    let _dpi = DpiScope::new().unwrap();
    let work = multi_monitors::work_for_window(win.hwnd).unwrap();
    unsafe { ShowWindow(win.hwnd, SW_MAXIMIZE) };
    wait_until(Duration::from_secs(1), || unsafe {
        IsZoomed(win.hwnd) != 0
    });
    assert!(bounds(win.hwnd).unwrap().visible.right < work.right - 50);

    crate::multi_window_caption::track(win.hwnd);
    wait_until(Duration::from_secs(2), || {
        bounds(win.hwnd).is_ok_and(|actual| maximized_outer_rect(&actual, work).is_none())
    });
    untrack_sync(win.hwnd);
}

/// 验证最大化 -> 最小化 -> 恢复（含 WPF_RESTORETOMAXIMIZED）后仍自动铺满工作区。
#[test]
fn minimized_from_maximized_restores_to_full_work_area() {
    let win = ControlledWindow::new(true, false);
    let _dpi = DpiScope::new().unwrap();
    let work = multi_monitors::work_for_window(win.hwnd).unwrap();
    crate::multi_window_caption::track(win.hwnd);
    std::thread::sleep(Duration::from_millis(80));

    unsafe { ShowWindow(win.hwnd, SW_MAXIMIZE) };
    wait_until(Duration::from_secs(2), || {
        (unsafe { IsZoomed(win.hwnd) != 0 })
            && bounds(win.hwnd).is_ok_and(|actual| maximized_outer_rect(&actual, work).is_none())
    });

    unsafe { ShowWindow(win.hwnd, SW_MINIMIZE) };
    wait_until(Duration::from_secs(1), || unsafe {
        IsIconic(win.hwnd) != 0
    });

    unsafe { ShowWindow(win.hwnd, SW_RESTORE) };
    wait_until(Duration::from_secs(2), || {
        (unsafe { IsIconic(win.hwnd) == 0 && IsZoomed(win.hwnd) != 0 })
            && bounds(win.hwnd).is_ok_and(|actual| maximized_outer_rect(&actual, work).is_none())
    });
    untrack_sync(win.hwnd);
}

/// 验证在最大化态下反复开启与关闭固定尺寸锁后，窗口仍保持铺满工作区无右侧缝隙。
#[test]
fn size_lock_toggle_while_maximized_preserves_full_work_area() {
    let win = ControlledWindow::new(true, false);
    let _dpi = DpiScope::new().unwrap();
    let work = multi_monitors::work_for_window(win.hwnd).unwrap();
    unsafe { ShowWindow(win.hwnd, SW_MAXIMIZE) };
    wait_until(Duration::from_secs(1), || unsafe {
        IsZoomed(win.hwnd) != 0
    });
    on_maximized(win.hwnd);
    wait_until(Duration::from_secs(2), || {
        bounds(win.hwnd).is_ok_and(|actual| maximized_outer_rect(&actual, work).is_none())
            && WindowOperation::claim(win.hwnd).is_ok()
    });

    for locked in [true, false] {
        crate::multi_window_size_lock::apply(win.hwnd, locked).unwrap();
        wait_until(Duration::from_secs(2), || {
            (unsafe { IsZoomed(win.hwnd) != 0 })
                && bounds(win.hwnd)
                    .is_ok_and(|actual| maximized_outer_rect(&actual, work).is_none())
        });
    }
}
