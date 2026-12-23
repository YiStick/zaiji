// 在 PerMonitorV2 对齐线程下创建离屏 DPI-Unaware 主窗与原图钉，验证自绘浮层跨 DPI 无漂移。
use super::{
    HWND,
    tests::{Fixture, wait_for},
};
use crate::{
    multi_caption_pin_rect::overlay_rect,
    multi_caption_pin_window::{overlay_hwnd_for, remove_owner, sync_owner},
    multi_window_caption::{AlignOutcome, query_owner_geometry},
};
use windows_sys::Win32::{
    Foundation::RECT,
    Graphics::Dwm::{DWMWA_EXTENDED_FRAME_BOUNDS, DwmGetWindowAttribute},
    UI::{
        HiDpi::{DPI_AWARENESS_CONTEXT_UNAWARE, SetThreadDpiAwarenessContext},
        WindowsAndMessaging::{
            CreateWindowExW, DestroyWindow, GetWindowRect, IsWindowVisible, WS_CAPTION,
            WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW, WS_MINIMIZEBOX, WS_POPUP, WS_SYSMENU,
            WS_THICKFRAME, WS_VISIBLE,
        },
    },
};

// 读取窗口物理可见边界（DWMWA_EXTENDED_FRAME_BOUNDS），失败时退回 GetWindowRect。
pub(super) fn visible_rect(hwnd: HWND) -> RECT {
    let mut rect = RECT::default();
    let hr = unsafe {
        DwmGetWindowAttribute(
            hwnd,
            DWMWA_EXTENDED_FRAME_BOUNDS as u32,
            (&mut rect as *mut RECT).cast(),
            std::mem::size_of::<RECT>() as u32,
        )
    };
    if hr >= 0 && rect.right > rect.left && rect.bottom > rect.top {
        return rect;
    }
    assert_ne!(unsafe { GetWindowRect(hwnd, &mut rect) }, 0);
    rect
}

// 验证在 PerMonitorV2 对齐线程下处理 DPI-Unaware 主窗时，自绘浮层精准贴左且无数百像素跨 DPI 漂移。
#[test]
fn aligns_dpi_unaware_window_overlay_without_cross_dpi_drift() {
    // 借用一次 Fixture 确保 Win32Window0title 窗口类已在当前测试进程注册。
    drop(Fixture::new());
    let native: Vec<u16> = "STATIC\0".encode_utf16().collect();
    let pin_class: Vec<u16> = "Win32Window0title\0".encode_utf16().collect();
    // SAFETY: 仅在当前测试线程短暂切换为 DPI-Unaware 创建离屏测试窗口并立即恢复。
    let previous = unsafe { SetThreadDpiAwarenessContext(DPI_AWARENESS_CONTEXT_UNAWARE) };
    let owner = unsafe {
        CreateWindowExW(
            WS_EX_NOACTIVATE,
            native.as_ptr(),
            std::ptr::null(),
            WS_CAPTION | WS_MINIMIZEBOX | WS_SYSMENU | WS_THICKFRAME | WS_VISIBLE,
            -20000,
            -20000,
            900,
            550,
            std::ptr::null_mut(),
            std::ptr::null_mut(),
            std::ptr::null_mut(),
            std::ptr::null(),
        )
    };
    let pin = unsafe {
        CreateWindowExW(
            WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW,
            pin_class.as_ptr(),
            std::ptr::null(),
            WS_POPUP | WS_VISIBLE,
            -19200,
            -19990,
            20,
            20,
            owner,
            std::ptr::null_mut(),
            std::ptr::null_mut(),
            std::ptr::null(),
        )
    };
    unsafe { SetThreadDpiAwarenessContext(previous) };
    assert!(!owner.is_null() && !pin.is_null());

    // RAII 清理本测试独占的两个离屏窗口及浮层，避免断言失败泄漏句柄。
    struct Guard(HWND, HWND);
    impl Drop for Guard {
        fn drop(&mut self) {
            remove_owner(self.0);
            unsafe {
                DestroyWindow(self.1);
                DestroyWindow(self.0);
            }
        }
    }
    let _guard = Guard(owner, pin);
    let _dpi = crate::multi_layout::DpiScope::new().unwrap();
    assert_eq!(
        sync_owner(owner, std::process::id()).unwrap(),
        AlignOutcome::Moved
    );
    wait_for(|| unsafe { IsWindowVisible(pin) == 0 });
    let overlay = overlay_hwnd_for(owner as usize).unwrap() as HWND;
    assert_ne!(unsafe { IsWindowVisible(overlay) }, 0);
    let geom = query_owner_geometry(owner).unwrap();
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
    let visible = visible_rect(owner);
    let distance_from_right = visible.right - actual.right;
    assert!(
        distance_from_right > 100 && distance_from_right < 350,
        "DPI-Unaware 窗口自绘浮层距右缘异常（{distance_from_right}px），疑似发生跨 DPI 漂移"
    );
    // 清理后原游戏图钉应恢复可见。
    remove_owner(owner);
    wait_for(|| unsafe { IsWindowVisible(pin) != 0 });
}
