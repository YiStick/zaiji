// 验证按显示器真实 DPI 估算的标准窗口标题栏与细边框高度与真实 Win32 窗口一致。
use super::*;
#[cfg(feature = "win32-desktop-tests")]
use crate::{multi_layout::DpiScope, multi_window_bounds};
#[cfg(feature = "win32-desktop-tests")]
use std::{
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
        mpsc,
    },
    thread,
    time::Duration,
};
#[cfg(feature = "win32-desktop-tests")]
use windows_sys::Win32::{
    Foundation::HWND,
    Graphics::Gdi::{MONITOR_DEFAULTTONEAREST, MonitorFromWindow},
    UI::WindowsAndMessaging::{
        CreateWindowExW, DestroyWindow, DispatchMessageW, MSG, PM_REMOVE, PeekMessageW,
        TranslateMessage, WS_EX_NOACTIVATE, WS_OVERLAPPEDWINDOW, WS_VISIBLE,
    },
};

// 创建标准无 TOOLWINDOW 扩展样式的离屏窗口，用于核实真实游戏同款标题栏高度。
#[cfg(feature = "win32-desktop-tests")]
struct StandardWindow {
    hwnd: HWND,
    stop: Arc<AtomicBool>,
    worker: Option<thread::JoinHandle<()>>,
}

#[cfg(feature = "win32-desktop-tests")]
impl StandardWindow {
    /// 在独立消息线程创建位于屏外的标准 WS_OVERLAPPEDWINDOW 窗口。
    fn new() -> Self {
        let stop = Arc::new(AtomicBool::new(false));
        let stopping = stop.clone();
        let (sender, receiver) = mpsc::channel();
        let worker = thread::spawn(move || {
            let _dpi = DpiScope::new().unwrap();
            let class: Vec<u16> = "STATIC\0".encode_utf16().collect();
            // SAFETY: STATIC 为系统已注册窗口类，窗口位于屏外并由本线程独占销毁。
            let hwnd = unsafe {
                CreateWindowExW(
                    WS_EX_NOACTIVATE,
                    class.as_ptr(),
                    std::ptr::null(),
                    WS_OVERLAPPEDWINDOW | WS_VISIBLE,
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
            assert!(!hwnd.is_null());
            sender.send(hwnd as usize).unwrap();
            let mut message = MSG::default();
            while !stopping.load(Ordering::Acquire) {
                while unsafe { PeekMessageW(&mut message, std::ptr::null_mut(), 0, 0, PM_REMOVE) }
                    != 0
                {
                    unsafe {
                        TranslateMessage(&message);
                        DispatchMessageW(&message);
                    }
                }
                thread::sleep(Duration::from_millis(2));
            }
            unsafe { DestroyWindow(hwnd) };
        });
        Self {
            hwnd: receiver.recv().unwrap() as HWND,
            stop,
            worker: Some(worker),
        }
    }
}

#[cfg(feature = "win32-desktop-tests")]
impl Drop for StandardWindow {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::Release);
        if let Some(worker) = self.worker.take() {
            worker.join().unwrap();
        }
    }
}

#[test]
fn estimate_for_dpi_scales_monotonically_and_passes_frame_validation() {
    let dpis = [96_u32, 120, 144, 168, 192];
    let mut previous_height = 0;
    for dpi in dpis {
        let hint = estimate_for_dpi(dpi);
        hint.frame().unwrap();
        assert_eq!(hint.extra_width, hint.border_left + hint.border_right);
        assert!(hint.extra_height > hint.border_top + hint.border_bottom);
        assert!(
            hint.extra_height > previous_height,
            "DPI {dpi} 估算高度 {} 应大于上一档 {previous_height}",
            hint.extra_height
        );
        previous_height = hint.extra_height;
    }
}

#[cfg(feature = "win32-desktop-tests")]
#[test]
fn estimate_for_monitor_matches_live_standard_win32_window() {
    let window = StandardWindow::new();
    let _dpi = DpiScope::new().unwrap();
    // SAFETY: window.hwnd 由本测试独占创建与销毁，只读取所属显示器句柄。
    let monitor = unsafe { MonitorFromWindow(window.hwnd, MONITOR_DEFAULTTONEAREST) };
    assert!(!monitor.is_null());
    let (dpi, estimated) = estimate_for_monitor(monitor);
    let actual = multi_window_bounds::bounds(window.hwnd).unwrap();
    let (client_w, client_h) = actual.client_size();
    let actual_extra_w = (actual.visible.right - actual.visible.left) - client_w;
    let actual_extra_h = (actual.visible.bottom - actual.visible.top) - client_h;
    assert!(dpi >= BASE_DPI);
    assert!(
        estimated.extra_height.abs_diff(actual_extra_h) <= 1,
        "DPI {dpi} 估算标题栏总高 {} 与真实窗口 {actual_extra_h} 偏差超过 1px",
        estimated.extra_height
    );
    assert!(
        estimated.extra_width.abs_diff(actual_extra_w) <= 2,
        "DPI {dpi} 估算左右边框 {} 与真实窗口 {actual_extra_w} 偏差超过 2px",
        estimated.extra_width
    );
}

#[test]
fn list_layout_monitors_populates_dpi_and_valid_estimated_frame() {
    let monitors = crate::multi_monitors::list_layout_monitors().unwrap();
    assert!(!monitors.is_empty());
    for monitor in monitors {
        assert!(monitor.dpi >= BASE_DPI);
        monitor.estimated_frame.frame().unwrap();
        assert!(monitor.estimated_frame.extra_height >= 24);
    }
}
