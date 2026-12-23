// 仅使用测试拥有的延迟消息窗口，验证重叠定位不附加等待、不跳过三次完整尺寸确认。
use crate::{
    multi_layout::DpiScope, multi_startup_protocol::StartupInput, multi_test_window::Fixture,
    multi_window_bounds::bounds,
};
use std::time::Duration;

#[path = "multi_startup_transient_tests.rs"]
mod transient_tests;

/// 从测试窗口当前客户区和外框生成同屏有效位置，不依赖真实游戏配置。
fn request(window: &Fixture, overlap: bool) -> StartupInput {
    let actual = bounds(window.hwnd).unwrap();
    StartupInput {
        id: "11111111-1111-4111-8111-111111111111".into(),
        width: actual.client.right - actual.client.left,
        height: actual.client.bottom - actual.client.top,
        tuning: Default::default(),
        token: None,
        load_sampling: Some(false),
        asynchronous_movement: Some(true),
        overlap_placement: Some(overlap),
        discovery_interval_ms: Some(100),
        confirmation_ms: None,
        plan_version: Some("fixture".into()),
        placement: Some(crate::multi_startup_placement::Placement {
            monitor_id: crate::multi_monitors::id_for_window(window.hwnd).unwrap(),
            x: 40,
            y: 50,
            width: actual.visible.right - actual.visible.left,
            height: actual.visible.bottom - actual.visible.top,
        }),
    }
}

#[test]
fn delayed_position_uses_the_confirmation_interval_instead_of_adding_its_own_sleep() {
    for overlap in [false, true] {
        let window = Fixture::with_initial_delay(Duration::from_millis(180));
        let _dpi = DpiScope::new().unwrap();
        let input = request(&window, overlap);
        let _operation =
            crate::multi_window_operation::WindowOperation::claim(window.hwnd).unwrap();
        let initialized = crate::multi_startup_initialize::initialize(window.hwnd, &input);
        assert!(initialized.placed);
        let resized = initialized.resize.unwrap();
        assert_eq!(resized.native_timing.confirm_samples, 3);
        assert!(resized.native_timing.confirm_wait_ms >= 750.0);
        assert_eq!(resized.native_timing.requests, 0);
        let trace = initialized.trace.unwrap();
        let position = trace.placement.unwrap();
        assert_eq!(position.requests, 1);
        assert_eq!(position.overlapped, overlap);
        if overlap {
            assert_eq!(position.wait_ms, 0.0);
        }
        assert_eq!(trace.after_placement, trace.after_confirmation);
        assert_eq!(trace.after_confirmation, trace.after_clamp);
        let work = crate::multi_monitors::work_for_window(window.hwnd).unwrap();
        let actual = bounds(window.hwnd).unwrap();
        assert_eq!(
            (actual.visible.left, actual.visible.top),
            (work.left + 40, work.top + 50)
        );
    }
}

#[test]
fn stale_placement_cache_cannot_turn_submission_into_ready_or_skip_confirmation() {
    let window = Fixture::new();
    let _dpi = DpiScope::new().unwrap();
    let mut input = request(&window, true);
    input.placement.as_mut().unwrap().width += 1;
    let initialized = crate::multi_startup_initialize::initialize(window.hwnd, &input);
    assert!(!initialized.placed);
    let resized = initialized.resize.unwrap();
    assert_eq!(resized.native_timing.confirm_samples, 3);
    assert!(resized.native_timing.confirm_wait_ms >= 750.0);
    assert!(initialized.trace.unwrap().placement.is_none());
}

#[test]
fn a_failure_during_shared_wait_cannot_be_reported_as_a_confirmed_size() {
    let window = Fixture::new();
    let _dpi = DpiScope::new().unwrap();
    let input = request(&window, true);
    let mut calls = 0;
    let result = crate::multi_window_sizing::resize_progress(
        window.hwnd,
        input.width,
        input.height,
        true,
        input.tuning,
        &mut None,
        |_| {
            calls += 1;
            if calls == 2 {
                return Err("夹具观察失败".into());
            }
            Ok(false)
        },
    );
    assert!(result.err().unwrap().contains("夹具观察失败"));
    assert_eq!(calls, 2);
}

#[test]
fn explicit_six_hundred_ms_strategy_requires_real_position_in_both_submission_modes() {
    for asynchronous in [false, true] {
        let window = Fixture::with_initial_delay(Duration::from_millis(100));
        let _dpi = DpiScope::new().unwrap();
        let mut input = request(&window, true);
        input.asynchronous_movement = Some(asynchronous);
        input.confirmation_ms = Some(600);
        let initialized = crate::multi_startup_initialize::initialize(window.hwnd, &input);
        let measured = initialized.resize.unwrap();
        assert!(initialized.placed);
        let report = initialized.trace.unwrap();
        assert!(report.size_confirmed);
        assert!(report.position_confirmed);
        assert!(report.position_failure.is_none());
        assert_eq!(report.confirmation.unwrap().used_ms, Some(600));
        assert_eq!(measured.native_timing.confirm_samples, 3);
        assert!(measured.native_timing.confirm_wait_ms >= 600.0);
    }
}

#[test]
fn late_position_drift_preserves_size_proof_and_reports_the_real_failure() {
    let window = Fixture::new();
    let _dpi = DpiScope::new().unwrap();
    let mut input = request(&window, true);
    input.asynchronous_movement = Some(false);
    input.confirmation_ms = Some(600);
    // handle仅指向本测试拥有的窗口，线程在夹具释放前join，不访问实际游戏。
    let handle = window.hwnd as usize;
    let drift = std::thread::spawn(move || {
        std::thread::sleep(Duration::from_millis(300));
        let _dpi = DpiScope::new().unwrap();
        // SAFETY：夹具所有者保持存活；只移动本测试窗口，不改变尺寸和激活。
        unsafe {
            use windows_sys::Win32::UI::WindowsAndMessaging::*;
            assert_ne!(
                SetWindowPos(
                    handle as _,
                    std::ptr::null_mut(),
                    500,
                    500,
                    0,
                    0,
                    SWP_NOSIZE | SWP_NOACTIVATE | SWP_NOZORDER
                ),
                0
            );
        }
    });
    let initialized = crate::multi_startup_initialize::initialize(window.hwnd, &input);
    drift.join().unwrap();
    assert!(!initialized.placed);
    let resized = initialized.resize.unwrap();
    assert_eq!(resized.native_timing.requests, 0);
    let report = initialized.trace.unwrap();
    assert!(report.size_confirmed);
    assert!(!report.position_confirmed);
    assert_eq!(report.stage, "position-fallback");
    assert_eq!(report.last_client, Some([input.width, input.height]));
    let failure = report.position_failure.unwrap();
    assert_eq!(failure.code, "position-timeout");
    assert_eq!(failure.samples[0].size_delta, [0, 0]);
    assert_ne!(failure.samples[0].visible_delta, [0, 0]);
    assert_eq!(failure.samples[0].os_error, None);
    let confirmation = report.confirmation.unwrap();
    assert_eq!(confirmation.used_ms, Some(750));
    assert_eq!(confirmation.fallback, Some("position-unconfirmed"));
}
