//! 仅供最大化与还原测试使用的独占 Win32 窗口夹具，模拟游戏宽度截断与还原漂移。

use super::forget;
use crate::{multi_layout::DpiScope, multi_monitors};
use std::{
    sync::{
        Arc, Once,
        atomic::{AtomicBool, Ordering},
        mpsc,
    },
    thread,
    time::{Duration, Instant},
};
use windows_sys::Win32::{
    Foundation::{HWND, LPARAM, LRESULT, WPARAM},
    UI::WindowsAndMessaging::{
        CreateWindowExW, DefWindowProcW, DestroyWindow, DispatchMessageW, GWLP_USERDATA,
        GetWindowLongPtrW, IsZoomed, MINMAXINFO, MSG, PM_REMOVE, PeekMessageW, RegisterClassW,
        SWP_NOACTIVATE, SWP_NOZORDER, SetWindowLongPtrW, SetWindowPos, TranslateMessage, WINDOWPOS,
        WM_GETMINMAXINFO, WM_SIZE, WM_WINDOWPOSCHANGING, WNDCLASSW, WS_EX_NOACTIVATE,
        WS_EX_TOOLWINDOW, WS_OVERLAPPEDWINDOW, WS_VISIBLE,
    },
};

// 模拟游戏在最大化时右侧截断 128px 及还原后自行缩偏到错误尺寸和位置。
const CLAMP_RIGHT_GAP_PX: i32 = 128;
const SIZE_RESTORED_PARAM: usize = 0;
const SIZE_MAXIMIZED_PARAM: usize = 2;

/// 受控窗口行为开关，通过 GWLP_USERDATA 仅由创建线程的窗口过程读取。
struct Behavior {
    clamp_maximize: bool,
    drift_on_restore: bool,
    was_maximized: AtomicBool,
    pending_drift: AtomicBool,
}

/// 测试用自定义窗口过程：按行为开关复现游戏最大化截断与还原漂移。
unsafe extern "system" fn test_wndproc(
    hwnd: HWND,
    msg: u32,
    wparam: WPARAM,
    lparam: LPARAM,
) -> LRESULT {
    // SAFETY: 仅本测试注册的窗口类使用该过程，GWLP_USERDATA 指向整个窗口期存活的 Behavior。
    let ptr = unsafe { GetWindowLongPtrW(hwnd, GWLP_USERDATA) } as *const Behavior;
    if !ptr.is_null() {
        let behavior = unsafe { &*ptr };
        if msg == WM_GETMINMAXINFO && behavior.clamp_maximize {
            let res = unsafe { DefWindowProcW(hwnd, msg, wparam, lparam) };
            let mmi = unsafe { &mut *(lparam as *mut MINMAXINFO) };
            mmi.ptMaxSize.x = (mmi.ptMaxSize.x - CLAMP_RIGHT_GAP_PX).max(400);
            mmi.ptMaxTrackSize.x = mmi.ptMaxSize.x;
            return res;
        }
        if msg == WM_WINDOWPOSCHANGING && behavior.clamp_maximize && unsafe { IsZoomed(hwnd) != 0 }
        {
            let pos = unsafe { &mut *(lparam as *mut WINDOWPOS) };
            if let Ok(work) = multi_monitors::work_for_window(hwnd) {
                let limit = (work.right - work.left - CLAMP_RIGHT_GAP_PX).max(400);
                if pos.cx > limit {
                    pos.cx = limit;
                }
            }
        }
        if msg == WM_SIZE && behavior.drift_on_restore {
            if wparam == SIZE_MAXIMIZED_PARAM {
                behavior.was_maximized.store(true, Ordering::Release);
            } else if wparam == SIZE_RESTORED_PARAM
                && behavior.was_maximized.swap(false, Ordering::AcqRel)
            {
                behavior.pending_drift.store(true, Ordering::Release);
            }
        }
    }
    unsafe { DefWindowProcW(hwnd, msg, wparam, lparam) }
}

/// 创建独占消息线程的受控窗口，并在销毁时释放窗口与线程。
pub(super) struct ControlledWindow {
    pub(super) hwnd: HWND,
    stop: Arc<AtomicBool>,
    worker: Option<thread::JoinHandle<()>>,
}

impl ControlledWindow {
    /// clamp_maximize 模拟最大化宽度截断，drift_on_restore 模拟还原后尺寸与位置漂移。
    pub(super) fn new(clamp_maximize: bool, drift_on_restore: bool) -> Self {
        static REGISTER: Once = Once::new();
        let class: Vec<u16> = "ZaijiMaximizeTestWindow\0".encode_utf16().collect();
        REGISTER.call_once(|| {
            let wc = WNDCLASSW {
                lpfnWndProc: Some(test_wndproc),
                lpszClassName: class.as_ptr(),
                ..Default::default()
            };
            // SAFETY: 仅在本测试进程注册独立测试窗口类，lpszClassName 为零结尾 UTF-16。
            unsafe { RegisterClassW(&wc) };
        });
        let stop = Arc::new(AtomicBool::new(false));
        let stopping = stop.clone();
        let (sender, receiver) = mpsc::channel();
        let worker = thread::spawn(move || {
            let _dpi = DpiScope::new().unwrap();
            let behavior = Box::new(Behavior {
                clamp_maximize,
                drift_on_restore,
                was_maximized: AtomicBool::new(false),
                pending_drift: AtomicBool::new(false),
            });
            let ptr = Box::into_raw(behavior);
            // SAFETY: 本线程独占创建和销毁窗口，不访问任何外部进程。
            let hwnd = unsafe {
                CreateWindowExW(
                    WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW,
                    class.as_ptr(),
                    std::ptr::null(),
                    WS_OVERLAPPEDWINDOW | WS_VISIBLE,
                    40,
                    40,
                    680,
                    420,
                    std::ptr::null_mut(),
                    std::ptr::null_mut(),
                    std::ptr::null_mut(),
                    std::ptr::null(),
                )
            };
            assert!(!hwnd.is_null());
            unsafe { SetWindowLongPtrW(hwnd, GWLP_USERDATA, ptr as isize) };
            sender.send(hwnd as usize).unwrap();
            let mut msg = MSG::default();
            while !stopping.load(Ordering::Acquire) {
                while unsafe { PeekMessageW(&mut msg, std::ptr::null_mut(), 0, 0, PM_REMOVE) } != 0
                {
                    unsafe {
                        TranslateMessage(&msg);
                        DispatchMessageW(&msg);
                    }
                }
                // 模拟游戏在 SW_RESTORE 后将窗口改为缩小且偏移的错误几何。
                if unsafe { (*ptr).pending_drift.swap(false, Ordering::AcqRel) }
                    && unsafe { IsZoomed(hwnd) == 0 }
                {
                    unsafe {
                        SetWindowPos(
                            hwnd,
                            std::ptr::null_mut(),
                            180,
                            140,
                            500,
                            310,
                            SWP_NOACTIVATE | SWP_NOZORDER,
                        );
                    }
                }
                thread::sleep(Duration::from_millis(4));
            }
            unsafe {
                SetWindowLongPtrW(hwnd, GWLP_USERDATA, 0);
                DestroyWindow(hwnd);
                drop(Box::from_raw(ptr));
            }
        });
        Self {
            hwnd: receiver.recv().unwrap() as HWND,
            stop,
            worker: Some(worker),
        }
    }
}

impl Drop for ControlledWindow {
    fn drop(&mut self) {
        forget(self.hwnd as usize);
        self.stop.store(true, Ordering::Release);
        if let Some(worker) = self.worker.take() {
            worker.join().unwrap();
        }
    }
}

/// 在有界超时内等待条件成立，失败时断言。
pub(super) fn wait_until(timeout: Duration, predicate: impl Fn() -> bool) {
    let deadline = Instant::now() + timeout;
    while Instant::now() < deadline {
        if predicate() {
            return;
        }
        thread::sleep(Duration::from_millis(15));
    }
    assert!(predicate());
}
