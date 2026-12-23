//! 验证排列准备阶段的混合 DPI 外框偏移换算与最小化/最大化窗口常规态恢复。

use super::*;
#[cfg(feature = "win32-desktop-tests")]
use crate::multi_test_window::Fixture;
#[cfg(feature = "win32-desktop-tests")]
use windows_sys::Win32::UI::WindowsAndMessaging::{SW_MAXIMIZE, SW_MINIMIZE};

/// 验证混合 DPI 下 DWM 不可见边框厚度变化时，能按新偏移重新换算精确外框坐标。
#[test]
fn mixed_dpi_frame_offset_recomputes_outer_coordinates() {
    let dpi_100 = WindowBounds {
        outer: RECT {
            left: 93,
            top: 100,
            right: 1387,
            bottom: 866,
        },
        visible: RECT {
            left: 100,
            top: 100,
            right: 1380,
            bottom: 859,
        },
        client: RECT {
            left: 101,
            top: 131,
            right: 1381,
            bottom: 851,
        },
    };
    let dpi_150 = WindowBounds {
        outer: RECT {
            left: 1909,
            top: 0,
            right: 3211,
            bottom: 785,
        },
        visible: RECT {
            left: 1920,
            top: 0,
            right: 3200,
            bottom: 774,
        },
        client: RECT {
            left: 1922,
            top: 46,
            right: 3202,
            bottom: 766,
        },
    };
    assert_ne!(frame_offset(&dpi_100), frame_offset(&dpi_150));
    assert_eq!(outer_for_visible((1920, 0), &dpi_100).unwrap(), (1913, 0));
    assert_eq!(outer_for_visible((1920, 0), &dpi_150).unwrap(), (1909, 0));
}

/// 验证最小化与最大化测试窗口在排列前均能自动恢复常规窗口态。
#[cfg(feature = "win32-desktop-tests")]
#[test]
fn restores_minimized_and_maximized_windows() {
    let fixture = Fixture::new();
    for command in [SW_MINIMIZE, SW_MAXIMIZE] {
        // SAFETY: fixture.hwnd 在本测试内有效。
        unsafe { ShowWindow(fixture.hwnd, command) };
        std::thread::sleep(Duration::from_millis(30));
        restore_normal(fixture.hwnd).unwrap();
        assert_eq!(unsafe { IsIconic(fixture.hwnd) }, 0);
        assert_eq!(unsafe { IsZoomed(fixture.hwnd) }, 0);
    }
}
