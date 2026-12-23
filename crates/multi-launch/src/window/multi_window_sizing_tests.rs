// 使用本测试进程拥有的离屏原生窗口验证多开窗口尺寸确认、工作区贴边与 600ms 回退 750ms 路径。
use super::{resize_configured, resize_known, resize_recorded};
use crate::{
    multi_startup_trace::Trace, multi_test_window::Fixture,
    multi_window_confirmation::Confirmation, multi_window_resize::ResizeTuning,
};
use std::{cell::Cell, rc::Rc};

#[test]
fn resize_known_and_recorded_confirm_exact_size_and_clamp_offscreen_window() {
    let fixture = Fixture::new();
    let tuning = ResizeTuning {
        adaptive: true,
        asynchronous: true,
    };

    // Fixture 初始位于 (-20000, -20000) 离屏区，resize_recorded 应同步完成尺寸确认、工作区贴边与诊断采样。
    let mut trace = Some(Trace::begin(fixture.hwnd, true));
    let outcome = resize_recorded(fixture.hwnd, 640, 360, true, tuning, &mut trace).unwrap();
    assert_eq!(outcome.client_width, 640);
    assert_eq!(outcome.client_height, 360);
    assert!(outcome.native_timing.operation_ms > 0.0);
    let report = trace.unwrap().report;
    assert_eq!(report.stage, "final-geometry");
    assert!(report.size_confirmed);
    assert!(report.after_confirmation.is_some());
    assert!(report.after_clamp.is_some());
    assert!(report.clamp.is_some());

    // 贴边回到工作区后再次调用 resize_known 保持精确尺寸。
    let second = resize_known(fixture.hwnd, 640, 360, false, tuning).unwrap();
    assert_eq!((second.client_width, second.client_height), (640, 360));
}

#[test]
fn resize_configured_falls_back_from_600ms_on_unconfirmed_position_and_propagates_progress_error() {
    let fixture = Fixture::new();
    let tuning = ResizeTuning {
        adaptive: true,
        asynchronous: true,
    };

    // 先把窗口调到目标尺寸，使下一轮命中初始精确匹配从而尝试 600ms 快速确认。
    let _ = resize_known(fixture.hwnd, 640, 360, false, tuning).unwrap();

    // 1) 首轮收尾定位返回 Ok(false) 时，600ms 策略必须作废并回退完整 750ms 复测。
    let position_signal = Rc::new(Cell::new(true));
    let mut confirmation = Confirmation::new(600, true, position_signal);
    let mut trace = Some(Trace::begin(fixture.hwnd, true));
    let mut final_calls = 0usize;
    let outcome = resize_configured(
        fixture.hwnd,
        (640, 360),
        true,
        tuning,
        &mut trace,
        &mut confirmation,
        |is_final| {
            if is_final {
                final_calls += 1;
                Ok(final_calls > 1)
            } else {
                Ok(true)
            }
        },
    )
    .unwrap();
    assert_eq!((outcome.client_width, outcome.client_height), (640, 360));
    assert_eq!(final_calls, 2);
    assert_eq!(confirmation.report.fallback, Some("position-unconfirmed"));
    assert_eq!(confirmation.report.used_ms, Some(750));

    // 2) progress 回调显式返回错误时应立即中断并透传错误文案。
    let mut err_confirmation = Confirmation::new(750, false, Rc::new(Cell::new(false)));
    let err = resize_configured(
        fixture.hwnd,
        (640, 360),
        false,
        tuning,
        &mut None,
        &mut err_confirmation,
        |is_final| {
            if is_final {
                Err("模拟定位收尾失败".into())
            } else {
                Ok(true)
            }
        },
    )
    .err()
    .unwrap();
    assert!(err.contains("模拟定位收尾失败"));
}

#[test]
fn resize_known_restores_maximized_window_before_applying_target_size() {
    use windows_sys::Win32::UI::WindowsAndMessaging::{IsZoomed, SW_MAXIMIZE, ShowWindow};

    let fixture = Fixture::new();
    let tuning = ResizeTuning {
        adaptive: false,
        asynchronous: false,
    };
    // SAFETY: fixture.hwnd 在本测试作用域内有效。
    unsafe { ShowWindow(fixture.hwnd, SW_MAXIMIZE) };
    std::thread::sleep(std::time::Duration::from_millis(40));
    assert_ne!(unsafe { IsZoomed(fixture.hwnd) }, 0);

    let outcome = resize_known(fixture.hwnd, 640, 360, false, tuning).unwrap();
    assert_eq!(unsafe { IsZoomed(fixture.hwnd) }, 0);
    assert_eq!((outcome.client_width, outcome.client_height), (640, 360));
}
