//! 单实例插件协议编解码、隐藏目标窗口构造/销毁、32/64 位指针槽封装与 `WM_COPYDATA` 唤醒转发辅助模块。

use std::{
    ffi::{OsStr, c_void},
    os::windows::ffi::OsStrExt,
    ptr,
    sync::atomic::{AtomicIsize, Ordering},
    time::Duration,
};
use windows_sys::Win32::{
    Foundation::{ERROR_ACCESS_DENIED, ERROR_ALREADY_EXISTS, HWND, LPARAM},
    System::{
        DataExchange::COPYDATASTRUCT, LibraryLoader::GetModuleHandleW,
        Threading::GetCurrentThreadId,
    },
    UI::WindowsAndMessaging::{
        self as w32wm, AllowSetForegroundWindow, CreateWindowExW, DestroyWindow, FindWindowW,
        GWL_STYLE, GWLP_USERDATA, GetWindowThreadProcessId, IsWindow, PostMessageW,
        RegisterClassExW, SMTO_ABORTIFHUNG, SMTO_NORMAL, SendMessageTimeoutW,
        WINDOW_LONG_PTR_INDEX, WM_COPYDATA, WM_USER, WNDCLASSEXW, WNDPROC, WS_EX_LAYERED,
        WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW, WS_EX_TRANSPARENT, WS_OVERLAPPED, WS_POPUP, WS_VISIBLE,
    },
};

pub(crate) const WMCOPYDATA_LEGACY_PIPE: usize = 1542;
pub(crate) const WMCOPYDATA_NUL: usize = 1543;
pub(crate) const WM_DESTROY_SELF: u32 = WM_USER + 0x5A1;
pub(crate) const MAX_COPYDATA_BYTES: usize = 65_536;

/// 判断 `CreateMutexW` 错误码是否表明已有另一实例持有互斥量（含跨权限 `ERROR_ACCESS_DENIED`）。
pub(crate) const fn is_existing_instance_mutex_error(win32_err: u32) -> bool {
    win32_err == ERROR_ALREADY_EXISTS || win32_err == ERROR_ACCESS_DENIED
}

/// 将字符串编码为以 NUL 结尾的 UTF-16 宽字符序列。
pub(crate) fn encode_wide(value: impl AsRef<OsStr>) -> Vec<u16> {
    value.as_ref().encode_wide().chain(Some(0)).collect()
}

/// 生成与 `tauri-plugin-single-instance` 完全一致的 `(类名, 窗口名, 互斥量名)` 协议三元组。
pub(crate) fn protocol_names(identifier: &str) -> (String, String, String) {
    (
        format!("{identifier}-sic"),
        format!("{identifier}-siw"),
        format!("{identifier}-sim"),
    )
}

/// 解码 `WM_COPYDATA` 载荷为 `(cwd, args)`；未知标识或超 64 KiB 载荷返回 `None`。
pub(crate) fn decode_copydata_payload(dw_data: usize, raw: &[u8]) -> Option<(String, Vec<String>)> {
    if raw.len() > MAX_COPYDATA_BYTES {
        return None;
    }
    let sep = match dw_data {
        WMCOPYDATA_NUL => '\0',
        WMCOPYDATA_LEGACY_PIPE => '|',
        _ => return None,
    };
    let effective = if sep == '|' {
        raw.split(|b| *b == 0).next().unwrap_or_default()
    } else {
        raw
    };
    let text = String::from_utf8_lossy(effective);
    let mut parts = text.split(sep);
    let cwd = parts.next().unwrap_or_default().to_owned();
    Some((cwd, parts.map(str::to_owned).collect()))
}

/// 查找已运行的首实例消息窗口（最多重试 40 × 25ms），授予前台激活权并发送 `WM_COPYDATA`。
pub(crate) fn notify_existing_instance(class_name: &[u16], window_name: &[u16]) {
    let cwd = std::env::current_dir().unwrap_or_default().into_os_string();
    let payload: Vec<String> = std::iter::once(cwd)
        .chain(std::env::args_os())
        .map(|s| s.to_string_lossy().into_owned())
        .collect();
    let joined = payload.join("\0");
    let bytes = joined.as_bytes();
    let cds = COPYDATASTRUCT {
        dwData: WMCOPYDATA_NUL,
        cbData: bytes.len().min(MAX_COPYDATA_BYTES) as u32,
        lpData: bytes.as_ptr() as *mut c_void,
    };
    // SAFETY: 宽串均以 NUL 结尾，`cds` 在同步 `SendMessageTimeoutW` 返回前保持栈上有效。
    unsafe {
        let mut hwnd: HWND = ptr::null_mut();
        for _ in 0..40 {
            hwnd = FindWindowW(class_name.as_ptr(), window_name.as_ptr());
            if !hwnd.is_null() {
                break;
            }
            std::thread::sleep(Duration::from_millis(25));
        }
        if !hwnd.is_null() {
            let mut pid = 0_u32;
            GetWindowThreadProcessId(hwnd, &mut pid);
            if pid != 0 {
                AllowSetForegroundWindow(pid);
            }
            let ptr_cds = (&raw const cds) as LPARAM;
            let _ = SendMessageTimeoutW(
                hwnd,
                WM_COPYDATA,
                0,
                ptr_cds,
                SMTO_NORMAL,
                10_000,
                ptr::null_mut(),
            );
        }
    }
}

/// 按 Win32 线程亲和规则销毁目标窗口；返回窗口在调用结束时是否已确切不存在（仅此时允许外部兜底释放 `Arc`）。
pub(crate) fn destroy_target_window(hwnd: HWND, owner_tid: u32) -> bool {
    // SAFETY: 同线程直接销毁；异线程先有界同步请求，超时若窗口仍存活则异步排入自毁消息并返回 `false` 保留 `GWLP_USERDATA` 所有权防 UAF。
    unsafe {
        if hwnd.is_null() || IsWindow(hwnd) == 0 {
            return true;
        }
        if GetCurrentThreadId() == owner_tid {
            DestroyWindow(hwnd);
        } else {
            let flags = SMTO_ABORTIFHUNG | SMTO_NORMAL;
            let sent =
                SendMessageTimeoutW(hwnd, WM_DESTROY_SELF, 0, 0, flags, 500, ptr::null_mut());
            if sent == 0 && IsWindow(hwnd) != 0 {
                let _ = PostMessageW(hwnd, WM_DESTROY_SELF, 0, 0);
            }
        }
        IsWindow(hwnd) == 0
    }
}

/// 注册隐藏工具窗口类并创建消息窗口；仅在成功返回非空 `HWND` 后绑定用户数据指针。
pub(crate) fn create_hidden_target_window<F>(
    class_name: &[u16],
    window_name: &[u16],
    proc_fn: WNDPROC,
    slot: &AtomicIsize,
    into_raw_data: F,
) -> HWND
where
    F: FnOnce() -> isize,
{
    // SAFETY: 以空 `lpParam` 创建隐藏工具窗口，仅在返回有效句柄后才移交并登记 `raw` 指针。
    unsafe {
        let hinst = GetModuleHandleW(ptr::null());
        let wc = WNDCLASSEXW {
            cbSize: std::mem::size_of::<WNDCLASSEXW>() as u32,
            style: 0,
            lpfnWndProc: proc_fn,
            cbClsExtra: 0,
            cbWndExtra: 0,
            hInstance: hinst,
            hIcon: ptr::null_mut(),
            hCursor: ptr::null_mut(),
            hbrBackground: ptr::null_mut(),
            lpszMenuName: ptr::null(),
            lpszClassName: class_name.as_ptr(),
            hIconSm: ptr::null_mut(),
        };
        RegisterClassExW(&wc);
        let ex_style = WS_EX_NOACTIVATE | WS_EX_TRANSPARENT | WS_EX_LAYERED | WS_EX_TOOLWINDOW;
        let (null_w, null_m) = (ptr::null_mut(), ptr::null_mut());
        let h = CreateWindowExW(
            ex_style,
            class_name.as_ptr(),
            window_name.as_ptr(),
            WS_OVERLAPPED,
            0,
            0,
            0,
            0,
            null_w,
            null_m,
            hinst,
            ptr::null(),
        );
        if !h.is_null() {
            let raw = into_raw_data();
            slot.store(raw, Ordering::Release);
            set_window_ptr(h, GWLP_USERDATA, raw);
            set_window_ptr(h, GWL_STYLE, (WS_VISIBLE | WS_POPUP) as isize);
        }
        h
    }
}

// SAFETY: 调用方保证 `hwnd` 为当前进程所属有效窗口句柄，32/64 位按平台指针宽度分发。
pub(crate) unsafe fn set_window_ptr(hwnd: HWND, idx: WINDOW_LONG_PTR_INDEX, val: isize) -> isize {
    #[cfg(target_pointer_width = "64")]
    // SAFETY: 64 位目标直接调用等宽 `SetWindowLongPtrW`。
    unsafe {
        w32wm::SetWindowLongPtrW(hwnd, idx, val)
    }
    #[cfg(target_pointer_width = "32")]
    // SAFETY: 32 位目标显式做 `i32` 等宽转换。
    unsafe {
        w32wm::SetWindowLongW(hwnd, idx, val as i32) as isize
    }
}

// SAFETY: 调用方保证 `hwnd` 为当前进程所属有效窗口句柄，32/64 位按平台指针宽度分发。
pub(crate) unsafe fn get_window_ptr(hwnd: HWND, idx: WINDOW_LONG_PTR_INDEX) -> isize {
    #[cfg(target_pointer_width = "64")]
    // SAFETY: 64 位目标直接调用等宽 `GetWindowLongPtrW`。
    unsafe {
        w32wm::GetWindowLongPtrW(hwnd, idx)
    }
    #[cfg(target_pointer_width = "32")]
    // SAFETY: 32 位目标显式将 `i32` 转回等宽 `isize`。
    unsafe {
        w32wm::GetWindowLongW(hwnd, idx) as isize
    }
}
