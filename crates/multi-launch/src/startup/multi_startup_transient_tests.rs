// 在测试自有窗口中制造两次最终复测之间的短暂尺寸反弹，验证事件与50ms兜底观察。
use super::request;
use crate::{multi_layout::DpiScope, multi_test_window::Fixture, multi_window_bounds::bounds};
use std::time::Duration;
use windows_sys::Win32::UI::WindowsAndMessaging::{
    SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOZORDER, SetWindowPos,
};

#[test]
fn a_short_rebound_between_two_final_samples_disables_fast_confirmation() {
    let window = Fixture::new();
    let _dpi = DpiScope::new().unwrap();
    let mut input = request(&window, true);
    input.confirmation_ms = Some(600);
    // handle只指向夹具自有窗口，线程在窗口释放前结束，不读取任何游戏配置。
    let handle = window.hwnd as usize;
    let rebound = std::thread::spawn(move || {
        std::thread::sleep(Duration::from_millis(250));
        let _dpi = DpiScope::new().unwrap();
        let actual = bounds(handle as _).unwrap();
        let width = actual.outer.right - actual.outer.left;
        let height = actual.outer.bottom - actual.outer.top;
        // SAFETY：句柄在夹具生命周期内有效；只改变本测试窗口宽度并保持位置和激活状态。
        unsafe {
            assert_ne!(
                SetWindowPos(
                    handle as _,
                    std::ptr::null_mut(),
                    0,
                    0,
                    width - 2,
                    height,
                    SWP_NOMOVE | SWP_NOACTIVATE | SWP_NOZORDER
                ),
                0
            );
        }
        std::thread::sleep(Duration::from_millis(100));
        // SAFETY：恢复同一测试窗口的原始宽高；本线程完成后才允许夹具销毁窗口。
        unsafe {
            assert_ne!(
                SetWindowPos(
                    handle as _,
                    std::ptr::null_mut(),
                    0,
                    0,
                    width,
                    height,
                    SWP_NOMOVE | SWP_NOACTIVATE | SWP_NOZORDER
                ),
                0
            );
        }
    });
    let initialized = crate::multi_startup_initialize::initialize(window.hwnd, &input);
    rebound.join().unwrap();
    let resized = initialized.resize.unwrap();
    let report = initialized.trace.unwrap();
    assert!(report.size_confirmed);
    assert!(report.position_confirmed);
    assert!(report.position_failure.is_none());
    assert_eq!(resized.native_timing.requests, 0);
    let confirmation = report.confirmation.unwrap();
    assert_eq!(confirmation.requested_ms, 600);
    assert_eq!(confirmation.used_ms, Some(750));
    assert_eq!(confirmation.fallback, Some("size-changed"));
    assert!(resized.native_timing.confirm_wait_ms >= 750.0);
}

#[test]
fn a_size_change_during_position_finish_restarts_full_confirmation() {
    let window = Fixture::new();
    let _dpi = DpiScope::new().unwrap();
    let actual = bounds(window.hwnd).unwrap();
    let size = (
        actual.client.right - actual.client.left,
        actual.client.bottom - actual.client.top,
    );
    let mut confirmation = crate::multi_window_confirmation::Confirmation::new(
        600,
        true,
        std::rc::Rc::new(std::cell::Cell::new(true)),
    );
    let mut changed = false;
    let measured = crate::multi_window_sizing::resize_configured(
        window.hwnd,
        size,
        true,
        Default::default(),
        &mut None,
        &mut confirmation,
        |finishing| {
            if finishing && !changed {
                changed = true;
                // SAFETY：仅在位置收尾时修改本测试拥有窗口的宽度，夹具仍保持存活。
                unsafe {
                    assert_ne!(
                        SetWindowPos(
                            window.hwnd,
                            std::ptr::null_mut(),
                            0,
                            0,
                            actual.outer.right - actual.outer.left - 2,
                            actual.outer.bottom - actual.outer.top,
                            SWP_NOMOVE | SWP_NOACTIVATE | SWP_NOZORDER
                        ),
                        0
                    );
                }
            }
            Ok(true)
        },
    )
    .unwrap();
    assert!(changed);
    assert_eq!(confirmation.report.used_ms, Some(750));
    assert_eq!(confirmation.report.fallback, Some("size-changed"));
    assert_eq!(measured.native_timing.requests, 1);
    assert!(measured.native_timing.confirm_wait_ms >= 600.0 + 750.0);
    assert_eq!((measured.client_width, measured.client_height), size);
}
