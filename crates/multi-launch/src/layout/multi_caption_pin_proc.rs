// ZaijiCaptionPin 窗口类注册、无激活分层窗口创建及鼠标悬停/按下/点击窗口过程。
use crate::{
    multi_caption_pin_store::{OVERLAYS, PinOverlay},
    multi_caption_pin_zorder::{
        commit_paint, handle_mouse_activate, restore_foreground_if_overlay, toggle_owner_topmost,
    },
};
use std::sync::OnceLock;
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
    /// 获取当前可执行模块句柄，用于注册本进程独占的图钉窗口类。
    fn GetModuleHandleW(name: *const u16) -> *mut std::ffi::c_void;
}

// 本客户端自绘标题栏图钉浮层的唯一窗口类名。
pub(crate) const PIN_CLASS_NAME: &str = "ZaijiCaptionPin";
// Win32 TrackMouseEvent(TME_LEAVE) 投递的鼠标离开客户区消息编号（WinUser.h）。
pub(crate) const WM_MOUSELEAVE: u32 = 0x02A3;

/// 进程内仅注册一次 ZaijiCaptionPin 窗口类，返回带空终止符的 UTF-16 类名切片。
fn ensure_window_class() -> Result<&'static [u16], String> {
    static CLASS_NAME: OnceLock<Result<Vec<u16>, String>> = OnceLock::new();
    let registered = CLASS_NAME.get_or_init(|| {
        let wide: Vec<u16> = PIN_CLASS_NAME
            .encode_utf16()
            .chain(std::iter::once(0))
            .collect();
        // SAFETY: 仅读取进程模块句柄与系统内置箭头光标，不修改全局状态。
        let desc = WNDCLASSEXW {
            cbSize: std::mem::size_of::<WNDCLASSEXW>() as u32,
            lpfnWndProc: Some(pin_wnd_proc),
            hInstance: unsafe { GetModuleHandleW(std::ptr::null()) },
            hCursor: unsafe { LoadCursorW(std::ptr::null_mut(), IDC_ARROW) },
            lpszClassName: wide.as_ptr(),
            ..Default::default()
        };
        // SAFETY: desc 全部字段已初始化，wide 生命周期覆盖 RegisterClassExW 调用。
        if unsafe { RegisterClassExW(&desc) } == 0 {
            return Err(std::io::Error::last_os_error().to_string());
        }
        Ok(wide)
    });
    registered.as_deref().map_err(Clone::clone)
}

/// 在当前消息线程为 owner 创建无父分层浮窗（激活策略由 WM_MOUSEACTIVATE 精确控制）。
pub(crate) fn create_overlay_window(owner: HWND) -> Result<HWND, String> {
    let class_name = ensure_window_class()?;
    // SAFETY: 不传跨进程 owner 规避 AttachThreadInput 挂起；常驻 WS_EX_TOPMOST 防前台主窗压底，
    //         配精准遮挡检测按需隐藏；不加 WS_EX_NOACTIVATE，由 WM_MOUSEACTIVATE 按需放行激活。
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

/// 从鼠标消息 LPARAM 拆出带符号客户区坐标，并判断是否位于当前浮层矩形内。
fn is_inside(entry: &PinOverlay, lparam: LPARAM) -> bool {
    let (x, y) = (
        (lparam & 0xFFFF) as i16 as i32,
        ((lparam >> 16) & 0xFFFF) as i16 as i32,
    );
    let (w, h) = entry.size();
    x >= 0 && y >= 0 && x < w && y < h
}

/// 在脱离 RefCell 借用后重绘指定主窗的浮层（如存在且视觉状态已变化）。
fn repaint_owner(owner_key: usize) {
    let paint = OVERLAYS.with(|map| {
        map.borrow_mut()
            .get_mut(&owner_key)
            .and_then(PinOverlay::prepare_paint)
    });
    commit_paint(paint, None);
}

/// 注册 TrackMouseEvent(TME_LEAVE)，确保指针离开浮层矩形时系统投递 WM_MOUSELEAVE。
fn arm_mouse_leave(hwnd: HWND) {
    // track 声明仅监听鼠标离开事件，悬停超时留零。
    let mut track = TRACKMOUSEEVENT {
        cbSize: std::mem::size_of::<TRACKMOUSEEVENT>() as u32,
        dwFlags: TME_LEAVE,
        hwndTrack: hwnd,
        dwHoverTime: 0,
    };
    // SAFETY: track.cbSize 已正确初始化，hwnd 为本线程拥有的浮层窗口。
    unsafe { TrackMouseEvent(&mut track) };
}

/// ZaijiCaptionPin 浮层窗口过程：拦截激活、跟踪悬停/按下高亮并响应左键点击置顶切换。
unsafe extern "system" fn pin_wnd_proc(
    hwnd: HWND,
    msg: u32,
    wparam: WPARAM,
    lparam: LPARAM,
) -> LRESULT {
    // owner_key 由创建阶段写入 GWLP_USERDATA，用于在线程局部表索引当前浮层。
    // SAFETY: GetWindowLongPtrW 只读查询本线程浮层绑定的主窗句柄值。
    let owner_key = unsafe { GetWindowLongPtrW(hwnd, GWLP_USERDATA) as usize };
    match msg {
        WM_MOUSEACTIVATE => handle_mouse_activate(owner_key, lparam),
        WM_NCHITTEST => HTCLIENT as LRESULT,
        WM_MOUSEMOVE => {
            let need_track = OVERLAYS.with(|map| {
                map.borrow_mut().get_mut(&owner_key).is_some_and(|entry| {
                    let inside = is_inside(entry, lparam);
                    entry.on_mouse_move(inside)
                })
            });
            if need_track {
                arm_mouse_leave(hwnd);
            }
            repaint_owner(owner_key);
            0
        }
        WM_MOUSELEAVE => {
            OVERLAYS.with(|map| {
                if let Some(entry) = map.borrow_mut().get_mut(&owner_key) {
                    entry.hovered = false;
                }
            });
            repaint_owner(owner_key);
            0
        }
        WM_LBUTTONDOWN => {
            // 先调用 SetCapture 再置按下态，防止已有捕获时同步派发的 WM_CAPTURECHANGED 误清状态。
            unsafe { SetCapture(hwnd) };
            OVERLAYS.with(|map| {
                if let Some(entry) = map.borrow_mut().get_mut(&owner_key) {
                    entry.hovered = true;
                    entry.pressed = true;
                    entry.pressed_inside = true;
                }
            });
            repaint_owner(owner_key);
            0
        }
        WM_LBUTTONUP => {
            let (should_toggle, rearm_leave) = OVERLAYS.with(|map| {
                map.borrow_mut()
                    .get_mut(&owner_key)
                    .map_or((false, false), |entry| {
                        let inside = is_inside(entry, lparam);
                        entry.on_lbutton_up(inside)
                    })
            });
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
            let was_pressed = OVERLAYS.with(|map| {
                map.borrow_mut()
                    .get_mut(&owner_key)
                    .is_some_and(PinOverlay::on_capture_lost)
            });
            if was_pressed {
                restore_foreground_if_overlay(owner_key, hwnd);
                repaint_owner(owner_key);
            }
            0
        }
        _ => unsafe { DefWindowProcW(hwnd, msg, wparam, lparam) },
    }
}
