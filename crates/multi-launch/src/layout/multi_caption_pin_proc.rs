// ZaijiCaptionPin 窗口类注册、无激活分层窗口创建及零 panic / try_borrow 鼠标交互窗口过程。
use crate::{
    multi_caption_pin_store::{OVERLAYS, PinOverlay},
    multi_caption_pin_zorder::{
        commit_paint, handle_mouse_activate, restore_foreground_if_overlay, toggle_owner_topmost,
    },
};
use std::{
    panic::{AssertUnwindSafe, catch_unwind},
    sync::OnceLock,
};
use windows_sys::Win32::{
    Foundation::{HWND, LPARAM, LRESULT, WPARAM},
    UI::{
        Input::KeyboardAndMouse::{
            ReleaseCapture, SetCapture, TME_LEAVE, TRACKMOUSEEVENT, TrackMouseEvent,
        },
        WindowsAndMessaging::{
            CreateWindowExW, DefWindowProcW, GWLP_USERDATA, GetWindowLongPtrW, HTCLIENT, IDC_ARROW,
            LoadCursorW, RegisterClassExW, SetWindowLongPtrW, WM_CAPTURECHANGED, WM_LBUTTONDOWN,
            WM_LBUTTONUP, WM_MOUSEACTIVATE, WM_MOUSEMOVE, WM_NCHITTEST, WNDCLASSEXW, WS_EX_LAYERED,
            WS_EX_TOOLWINDOW, WS_EX_TOPMOST, WS_POPUP,
        },
    },
};

#[link(name = "kernel32")]
unsafe extern "system" {
    fn GetModuleHandleW(name: *const u16) -> *mut std::ffi::c_void;
}

pub(crate) const PIN_CLASS_NAME: &str = "ZaijiCaptionPin";
pub(crate) const WM_MOUSELEAVE: u32 = 0x02A3;

fn ensure_window_class() -> Result<&'static [u16], String> {
    static CLASS_NAME: OnceLock<Result<Vec<u16>, String>> = OnceLock::new();
    let registered = CLASS_NAME.get_or_init(|| {
        let wide: Vec<u16> = PIN_CLASS_NAME.encode_utf16().chain(Some(0)).collect();
        // SAFETY: 仅读取进程模块句柄与系统内置箭头光标，并注册本进程独占浮层窗口类。
        unsafe {
            let desc = WNDCLASSEXW {
                cbSize: std::mem::size_of::<WNDCLASSEXW>() as u32,
                lpfnWndProc: Some(pin_wnd_proc),
                hInstance: GetModuleHandleW(std::ptr::null()),
                hCursor: LoadCursorW(std::ptr::null_mut(), IDC_ARROW),
                lpszClassName: wide.as_ptr(),
                ..Default::default()
            };
            if RegisterClassExW(&desc) == 0 {
                return Err(std::io::Error::last_os_error().to_string());
            }
        }
        Ok(wide)
    });
    registered.as_deref().map_err(Clone::clone)
}

pub(crate) fn create_overlay_window(owner: HWND) -> Result<HWND, String> {
    let class_name = ensure_window_class()?;
    // SAFETY: 不传跨进程 owner 规避 AttachThreadInput 挂起；常驻 WS_EX_TOPMOST 配精准遮挡显隐控制。
    let hwnd = unsafe {
        CreateWindowExW(
            WS_EX_LAYERED | WS_EX_TOOLWINDOW | WS_EX_TOPMOST,
            class_name.as_ptr(),
            std::ptr::null(),
            WS_POPUP,
            0,
            0,
            1,
            1,
            std::ptr::null_mut(),
            std::ptr::null_mut(),
            GetModuleHandleW(std::ptr::null()),
            std::ptr::null(),
        )
    };
    if hwnd.is_null() {
        return Err(std::io::Error::last_os_error().to_string());
    }
    // SAFETY: 写入所属主窗句柄数值供窗口过程反查状态。
    unsafe { SetWindowLongPtrW(hwnd, GWLP_USERDATA, owner as isize) };
    Ok(hwnd)
}

fn is_inside(entry: &PinOverlay, lparam: LPARAM) -> bool {
    let (x, y) = (
        (lparam & 0xFFFF) as i16 as i32,
        ((lparam >> 16) & 0xFFFF) as i16 as i32,
    );
    let (w, h) = entry.size();
    x >= 0 && y >= 0 && x < w && y < h
}

fn with_entry_mut<R>(owner_key: usize, f: impl FnOnce(&mut PinOverlay) -> R) -> Option<R> {
    OVERLAYS.with(|map| map.try_borrow_mut().ok()?.get_mut(&owner_key).map(f))
}

fn repaint_owner(owner_key: usize) {
    commit_paint(
        with_entry_mut(owner_key, PinOverlay::prepare_paint).flatten(),
        None,
    );
}

fn arm_mouse_leave(hwnd: HWND) {
    let mut track = TRACKMOUSEEVENT {
        cbSize: std::mem::size_of::<TRACKMOUSEEVENT>() as u32,
        dwFlags: TME_LEAVE,
        hwndTrack: hwnd,
        dwHoverTime: 0,
    };
    // SAFETY: track.cbSize 已正确初始化，hwnd 为本线程拥有的浮层窗口。
    unsafe { TrackMouseEvent(&mut track) };
}

fn handle_pin_message(hwnd: HWND, msg: u32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
    // SAFETY: GetWindowLongPtrW 只读查询本线程浮层绑定的主窗句柄值。
    let owner_key = unsafe { GetWindowLongPtrW(hwnd, GWLP_USERDATA) as usize };
    match msg {
        WM_MOUSEACTIVATE => handle_mouse_activate(owner_key, lparam),
        WM_NCHITTEST => HTCLIENT as LRESULT,
        WM_MOUSEMOVE => {
            if with_entry_mut(owner_key, |e| e.on_mouse_move(is_inside(e, lparam))).unwrap_or(false)
            {
                arm_mouse_leave(hwnd);
            }
            repaint_owner(owner_key);
            0
        }
        WM_MOUSELEAVE => {
            let _ = with_entry_mut(owner_key, |e| e.hovered = false);
            repaint_owner(owner_key);
            0
        }
        WM_LBUTTONDOWN => {
            // SAFETY: 先捕获鼠标再置按下态，防止同步派发的 WM_CAPTURECHANGED 误清状态。
            unsafe { SetCapture(hwnd) };
            let _ = with_entry_mut(owner_key, |entry| {
                entry.hovered = true;
                entry.pressed = true;
                entry.pressed_inside = true;
            });
            repaint_owner(owner_key);
            0
        }
        WM_LBUTTONUP => {
            let (should_toggle, rearm_leave) =
                with_entry_mut(owner_key, |e| e.on_lbutton_up(is_inside(e, lparam)))
                    .unwrap_or((false, false));
            // SAFETY: 释放本线程鼠标捕获。
            unsafe { ReleaseCapture() };
            if rearm_leave {
                arm_mouse_leave(hwnd);
            }
            if should_toggle {
                toggle_owner_topmost(owner_key);
            } else {
                restore_foreground_if_overlay(owner_key, hwnd);
                repaint_owner(owner_key);
            }
            0
        }
        WM_CAPTURECHANGED => {
            if with_entry_mut(owner_key, PinOverlay::on_capture_lost).unwrap_or(false) {
                restore_foreground_if_overlay(owner_key, hwnd);
                repaint_owner(owner_key);
            }
            0
        }
        // SAFETY: 未拦截的其余消息转交系统默认窗口过程。
        _ => unsafe { DefWindowProcW(hwnd, msg, wparam, lparam) },
    }
}

/// ZaijiCaptionPin 浮层窗口过程：全程 `try_borrow` + `catch_unwind` 守护，严禁跨 FFI 边界展开。
unsafe extern "system" fn pin_wnd_proc(
    hwnd: HWND,
    msg: u32,
    wparam: WPARAM,
    lparam: LPARAM,
) -> LRESULT {
    catch_unwind(AssertUnwindSafe(|| {
        handle_pin_message(hwnd, msg, wparam, lparam)
    }))
    // SAFETY: 极端异常兜底交由系统默认窗口过程，防止跨 `extern "system"` 触发进程中止。
    .unwrap_or_else(|_| unsafe { DefWindowProcW(hwnd, msg, wparam, lparam) })
}
