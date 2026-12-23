// 在本测试独占的离屏窗口上验证提前定位条件与完整尺寸确认，不触及真实游戏。
use crate::{multi_layout::DpiScope, multi_test_window::Fixture, multi_window_bounds::bounds};

#[test]
fn early_position_requires_current_monitor_and_matching_real_frame() {
    let window = Fixture::new();
    let _dpi = DpiScope::new().unwrap();
    let before = bounds(window.hwnd).unwrap();
    let width = before.client.right - before.client.left;
    let height = before.client.bottom - before.client.top;
    let mut plan = crate::multi_startup_placement::Placement {
        monitor_id: "disconnected-monitor".into(),
        x: 64,
        y: 64,
        width: before.visible.right - before.visible.left,
        height: before.visible.bottom - before.visible.top,
    };
    assert!(
        !crate::multi_startup_placement::apply(window.hwnd, width, height, Some(&plan)).unwrap()
    );
    assert_eq!(
        bounds(window.hwnd).unwrap().visible.left,
        before.visible.left
    );
    plan.monitor_id = crate::multi_monitors::id_for_window(window.hwnd).unwrap();
    plan.width += 1;
    assert!(
        !crate::multi_startup_placement::apply(window.hwnd, width, height, Some(&plan)).unwrap()
    );
    plan.width -= 1;
    assert!(
        crate::multi_startup_placement::apply(window.hwnd, width, height, Some(&plan)).unwrap()
    );
    let work = crate::multi_monitors::work_area(&plan.monitor_id).unwrap();
    let after = bounds(window.hwnd).unwrap();
    assert_eq!(
        (after.visible.left, after.visible.top),
        (work.left + 64, work.top + 64)
    );
    let result = crate::multi_window_sizing::resize_known(
        window.hwnd,
        width,
        height,
        true,
        crate::multi_window_resize::ResizeTuning {
            adaptive: true,
            asynchronous: true,
        },
    )
    .unwrap();
    assert_eq!(result.native_timing.requests, 0);
    assert_eq!(result.native_timing.confirm_samples, 3);
    assert!(result.native_timing.confirm_wait_ms >= 750.0);
    let final_bounds = bounds(window.hwnd).unwrap();
    assert_eq!(
        (final_bounds.visible.left, final_bounds.visible.top),
        (after.visible.left, after.visible.top)
    );
}

#[test]
fn full_size_confirmation_keeps_the_same_bottom_border_rule_as_layout() {
    let window = Fixture::new();
    let _dpi = DpiScope::new().unwrap();
    let actual = bounds(window.hwnd).unwrap();
    let work = crate::multi_monitors::work_for_window(window.hwnd).unwrap();
    let frame = crate::multi_window_bounds::frame(window.hwnd, &actual);
    let height = actual.visible.bottom - actual.visible.top;
    let bottom = work.bottom - height + frame.bottom;
    crate::multi_window_position::place(window.hwnd, work.left + 40, bottom).unwrap();
    let mut trace = Some(crate::multi_startup_trace::Trace::begin(window.hwnd, true));
    let result = crate::multi_window_sizing::resize_recorded(
        window.hwnd,
        actual.client.right - actual.client.left,
        actual.client.bottom - actual.client.top,
        true,
        Default::default(),
        &mut trace,
    )
    .unwrap();
    assert_eq!(result.native_timing.confirm_samples, 3);
    assert!(result.native_timing.confirm_wait_ms >= 750.0);
    assert_eq!(bounds(window.hwnd).unwrap().visible.top, bottom);
    let trace = trace.unwrap().report;
    assert_eq!(trace.after_confirmation, Some((0, 0)));
    assert_eq!(trace.after_clamp, Some((0, 0)));
    assert!(trace.clamp.is_none());
}
