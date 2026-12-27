//! 跨进程窗口消息泵响应性快速探测，防止切图卡死或挂起的游戏窗口阻塞崽记消息线程与退出收尾。

use windows_sys::Win32::{
    Foundation::HWND,
    UI::WindowsAndMessaging::{IsWindow, SMTO_ABORTIFHUNG, SendMessageTimeoutW, WM_NULL},
};

/// 默认跨进程窗口响应探测超时上限（毫秒）：兼容短暂线程调度抖动，同时保证退出收尾百毫秒级返回。
const RESPONSIVE_PROBE_TIMEOUT_MS: u32 = 220;

/// 以默认有界超时向目标窗口发送无副作用 `WM_NULL`，核实其所属线程消息泵当前可响应。
pub(crate) fn is_responsive_window(hwnd: HWND) -> bool {
    is_responsive_within(hwnd, RESPONSIVE_PROBE_TIMEOUT_MS)
}

/// 按指定毫秒上限探测目标窗口消息泵是否响应；空句柄、已销毁窗口或挂起窗口均返回 `false`。
pub(crate) fn is_responsive_within(hwnd: HWND, timeout_ms: u32) -> bool {
    if hwnd.is_null() {
        return false;
    }
    // SAFETY: IsWindow 与 SendMessageTimeoutW(WM_NULL) 为纯只读无副作用探测，SMTO_ABORTIFHUNG 保证有界返回。
    unsafe {
        if IsWindow(hwnd) == 0 {
            return false;
        }
        let mut result = 0_usize;
        SendMessageTimeoutW(
            hwnd,
            WM_NULL,
            0,
            0,
            SMTO_ABORTIFHUNG,
            timeout_ms,
            &mut result,
        ) != 0
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::multi_test_window::Fixture;
    use std::{
        sync::{
            Arc,
            atomic::{AtomicBool, Ordering},
            mpsc,
        },
        time::Duration,
    };
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        CreateWindowExW, DestroyWindow, GetDesktopWindow, WS_EX_NOACTIVATE, WS_POPUP,
    };

    #[test]
    fn detects_responsive_vs_hung_windows_and_rejects_non_game_owner_capture() {
        assert!(!is_responsive_window(std::ptr::null_mut()));
        assert!(!is_responsive_within(usize::MAX as HWND, 20));
        let live = Fixture::new();
        assert!(is_responsive_window(live.hwnd));

        // 构造不泵送消息的挂起线程窗口，断言探测在有界毫秒内返回 false 而不永久阻塞。
        let release = Arc::new(AtomicBool::new(false));
        let release_worker = Arc::clone(&release);
        let (tx, rx) = mpsc::channel();
        let hung_thread = std::thread::spawn(move || {
            let cls: Vec<u16> = "STATIC\0".encode_utf16().collect();
            let hwnd = unsafe {
                CreateWindowExW(
                    WS_EX_NOACTIVATE,
                    cls.as_ptr(),
                    std::ptr::null(),
                    WS_POPUP,
                    -25000,
                    -25000,
                    100,
                    100,
                    std::ptr::null_mut(),
                    std::ptr::null_mut(),
                    std::ptr::null_mut(),
                    std::ptr::null(),
                )
            };
            tx.send(hwnd as usize).unwrap();
            while !release_worker.load(Ordering::Acquire) {
                std::thread::sleep(Duration::from_millis(10));
            }
            unsafe { DestroyWindow(hwnd) };
        });
        let hung_hwnd = rx.recv().unwrap() as HWND;
        assert!(!is_responsive_within(hung_hwnd, 40));
        release.store(true, Ordering::Release);
        hung_thread.join().unwrap();

        // H-03 断言：系统桌面窗口所属外部非游戏进程必须被 Owner::capture 与映像白名单拒绝。
        assert!(crate::multi_caption_watch::is_managed_game_image(
            r"D:\Onmyoji\bin\onmyoji.exe"
        ));
        assert!(crate::multi_caption_watch::is_managed_game_image(
            r"D:\Onmyoji\bin\onmyoji_future.exe"
        ));
        assert!(!crate::multi_caption_watch::is_managed_game_image(
            r"C:\Windows\explorer.exe"
        ));
        let desktop = unsafe { GetDesktopWindow() };
        if !desktop.is_null() {
            assert!(crate::multi_position_owner::Owner::capture(desktop).is_err());
        }
    }
}
