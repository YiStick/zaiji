// 测试专用离屏原生窗口；仅创建和销毁本测试拥有的窗口及消息线程。
use crate::multi_layout::DpiScope;
use std::{
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
        mpsc,
    },
    thread,
    time::Duration,
};
use windows_sys::Win32::{
    Foundation::HWND,
    UI::WindowsAndMessaging::{
        CreateWindowExW, DestroyWindow, DispatchMessageW, MSG, PM_REMOVE, PeekMessageW,
        TranslateMessage, WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW, WS_OVERLAPPEDWINDOW, WS_VISIBLE,
    },
};

// 本夹具拥有离屏窗口的线程；stop、worker 保证操作结束后才销毁目标。
pub struct Fixture {
    pub hwnd: HWND,
    stop: Arc<AtomicBool>,
    worker: Option<thread::JoinHandle<()>>,
}

impl Fixture {
    // 创建同进程、不同消息线程拥有的原生窗口，用于真实验证异步消息投递。
    pub fn new() -> Self {
        Self::with_initial_delay(Duration::ZERO)
    }

    /// delay只延迟测试拥有窗口的消息泵，用于验证异步投递不能被误报为完成。
    pub fn with_initial_delay(delay: Duration) -> Self {
        let stop = Arc::new(AtomicBool::new(false));
        let stopping = stop.clone();
        let (sender, receiver) = mpsc::channel();
        let worker = thread::spawn(move || {
            let _dpi = DpiScope::new().unwrap();
            let class: Vec<u16> = "STATIC\0".encode_utf16().collect();
            // SAFETY: 系统 STATIC 类已注册，字符串以零结尾；本线程创建并独占销毁窗口。
            let hwnd = unsafe {
                CreateWindowExW(
                    WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW,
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
            thread::sleep(delay);
            let mut message = MSG::default();
            while !stopping.load(Ordering::Acquire) {
                // SAFETY: message 有效，只泵送本夹具窗口所属线程的消息。
                while unsafe { PeekMessageW(&mut message, std::ptr::null_mut(), 0, 0, PM_REMOVE) }
                    != 0
                {
                    // SAFETY: 分发本线程刚读取的消息，不访问其他进程。
                    unsafe {
                        TranslateMessage(&message);
                        DispatchMessageW(&message);
                    }
                }
                thread::sleep(Duration::from_millis(2));
            }
            // SAFETY: 窗口由当前线程创建，所有借用方已经结束尺寸操作。
            unsafe {
                DestroyWindow(hwnd);
            }
        });
        Self {
            hwnd: receiver.recv().unwrap() as HWND,
            stop,
            worker: Some(worker),
        }
    }
}

impl Default for Fixture {
    fn default() -> Self {
        Self::new()
    }
}

impl Drop for Fixture {
    // 只结束当前夹具消息线程，不结束进程或操作按名称发现的其他窗口。
    fn drop(&mut self) {
        self.stop.store(true, Ordering::Release);
        if let Some(worker) = self.worker.take() {
            worker.join().unwrap();
        }
    }
}
