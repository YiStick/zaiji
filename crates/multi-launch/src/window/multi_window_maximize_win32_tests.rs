//! 使用独占受控 Win32 窗口端到端验证最大化铺满工作区、还原自动恢复与排列抑制。

use super::{
    fixture::{ControlledWindow, wait_until},
    *,
};
use crate::{
    multi_layout::DpiScope, multi_layout_math::WindowSize, multi_monitors,
    multi_window_operation::WindowOperation,
};
use std::{collections::HashMap, time::Duration};
use windows_sys::Win32::UI::WindowsAndMessaging::{IsZoomed, SW_MAXIMIZE, SW_RESTORE, ShowWindow};

/// 复现 Bug 2：游戏在 WM_GETMINMAXINFO/WM_WINDOWPOSCHANGING 截断宽度且开启固定尺寸锁后，仍能铺满工作区。
#[test]
fn clamped_maximized_window_expands_to_full_work_area_even_when_size_locked() {
    let win = ControlledWindow::new(true, false);
    let _dpi = DpiScope::new().unwrap();
    crate::multi_window_size_lock::apply(win.hwnd, true).unwrap();
    let work = multi_monitors::work_for_window(win.hwnd).unwrap();
    // SAFETY: win.hwnd 由本测试独占创建与销毁。
    unsafe { ShowWindow(win.hwnd, SW_MAXIMIZE) };
    wait_until(Duration::from_secs(1), || unsafe {
        IsZoomed(win.hwnd) != 0
    });
    let before = bounds(win.hwnd).unwrap();
    assert!(
        before.visible.right < work.right - 50,
        "前置条件：受控窗口应先被截断留出右侧缝隙"
    );

    on_maximized(win.hwnd);
    wait_until(Duration::from_secs(2), || {
        bounds(win.hwnd).is_ok_and(|actual| maximized_outer_rect(&actual, work).is_none())
    });
    assert_ne!(unsafe { IsZoomed(win.hwnd) }, 0);
}

/// 复现 Bug 1：最大化后点还原触发游戏缩小偏移，自动恢复至最大化前的精确客户区与位置；排列抑制不冲突。
#[test]
fn drifting_restore_recovers_exact_size_and_position_and_arrange_restores_from_maximize() {
    let win = ControlledWindow::new(false, true);
    let _dpi = DpiScope::new().unwrap();
    crate::multi_window_resize::exact(win.hwnd, 640, 360, false, Default::default()).unwrap();
    let work = multi_monitors::work_for_window(win.hwnd).unwrap();
    crate::multi_window_position::place(win.hwnd, work.left + 40, work.top + 40).unwrap();
    record_normal(win.hwnd);
    let expected = snapshot(win.hwnd).unwrap();
    assert_eq!((expected.client_width, expected.client_height), (640, 360));
    assert_eq!(
        (expected.visible_left, expected.visible_top),
        (work.left + 40, work.top + 40)
    );

    // 1) 最大化后手动还原：模拟游戏缩偏，触发 on_restored 自动精确恢复尺寸与位置。
    unsafe { ShowWindow(win.hwnd, SW_MAXIMIZE) };
    wait_until(Duration::from_secs(1), || unsafe {
        IsZoomed(win.hwnd) != 0
    });
    unsafe { ShowWindow(win.hwnd, SW_RESTORE) };
    wait_until(Duration::from_secs(1), || unsafe {
        IsZoomed(win.hwnd) == 0
    });
    on_restored(win.hwnd, true);
    wait_until(Duration::from_secs(3), || {
        bounds(win.hwnd).is_ok_and(|actual| !needs_restore(&actual, &expected, true))
            && WindowOperation::claim(win.hwnd).is_ok()
    });

    // 2) 最大化态下直接执行排列：抑制后台自动还原，且排列引擎自动校正还原漂移回设定尺寸。
    unsafe { ShowWindow(win.hwnd, SW_MAXIMIZE) };
    wait_until(Duration::from_secs(1), || unsafe {
        IsZoomed(win.hwnd) != 0
    });
    let monitor_id = multi_monitors::id_for_window(win.hwnd).unwrap();
    let mut windows = vec![WindowSize {
        id: "w1".into(),
        width: 640,
        height: 360,
        x: 0,
        y: 0,
    }];
    let report = crate::multi_layout_engine::arrange(
        work,
        &mut windows,
        &[(0, win.hwnd)],
        "grid",
        1,
        0,
        0,
        &HashMap::new(),
        None,
        true,
        &monitor_id,
    )
    .unwrap();
    assert_eq!(report.count, 1);
    assert_eq!(bounds(win.hwnd).unwrap().client_size(), (640, 360));
}

/// 端到端验证通过真实 WinEvent 订阅（multi_window_caption::track）同时自动完成最大化铺满与还原恢复。
#[test]
fn winevent_watch_end_to_end_expands_maximize_and_recovers_drifting_restore() {
    let win = ControlledWindow::new(true, true);
    let _dpi = DpiScope::new().unwrap();
    let work = multi_monitors::work_for_window(win.hwnd).unwrap();
    crate::multi_window_resize::exact(win.hwnd, 640, 360, false, Default::default()).unwrap();
    crate::multi_window_position::place(win.hwnd, work.left + 60, work.top + 50).unwrap();
    record_normal(win.hwnd);
    let expected = snapshot(win.hwnd).unwrap();
    crate::multi_window_caption::track(win.hwnd);
    std::thread::sleep(Duration::from_millis(80));

    // 仅发原生 SW_MAXIMIZE，验证后台事件订阅自动铺满工作区。
    unsafe { ShowWindow(win.hwnd, SW_MAXIMIZE) };
    wait_until(Duration::from_secs(3), || {
        (unsafe { IsZoomed(win.hwnd) != 0 })
            && bounds(win.hwnd).is_ok_and(|actual| maximized_outer_rect(&actual, work).is_none())
            && WindowOperation::claim(win.hwnd).is_ok()
    });

    // 仅发原生 SW_RESTORE，验证后台事件订阅自动恢复精确客户区与原位置。
    unsafe { ShowWindow(win.hwnd, SW_RESTORE) };
    wait_until(Duration::from_secs(3), || {
        (unsafe { IsZoomed(win.hwnd) == 0 })
            && bounds(win.hwnd).is_ok_and(|actual| !needs_restore(&actual, &expected, true))
            && WindowOperation::claim(win.hwnd).is_ok()
    });
}
