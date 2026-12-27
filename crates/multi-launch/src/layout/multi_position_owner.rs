// 移动期间持有原进程内核对象；每次读写前核实原进程与主窗口归属。
use std::os::windows::io::{AsRawHandle, FromRawHandle, OwnedHandle};
use windows_sys::Win32::{
    Foundation::{HWND, WAIT_TIMEOUT},
    System::Threading::{OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION, WaitForSingleObject},
    UI::WindowsAndMessaging::{GetWindowThreadProcessId, IsWindow},
};

pub(crate) struct Owner {
    // handle绑定原进程对象，pid只用于检查窗口归属，不能单独证明进程身份。
    handle: OwnedHandle,
    pid: u32,
}

impl Owner {
    /// hwnd由上游核实；取得只读等待句柄后在同一句柄上核实受管游戏身份并复查窗口归属。
    pub fn capture(hwnd: HWND) -> Result<Self, String> {
        let mut pid = 0;
        // SAFETY：只读取当前窗口归属，失败时不提交任何位置请求。
        unsafe { GetWindowThreadProcessId(hwnd, &mut pid) };
        if pid == 0 {
            return Err("原游戏窗口已失效。".into());
        }
        // SAFETY：只请求查询和同步权限，句柄不继承，不修改进程。
        let raw = unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION | 0x00100000, 0, pid) };
        if raw.is_null() {
            return Err("无法核实原窗口进程。".into());
        }
        // SAFETY：本次成功打开的句柄由 OwnedHandle 唯一释放。
        let handle = unsafe { OwnedHandle::from_raw_handle(raw) };
        if !crate::multi_caption_watch::verify_open_window_process(handle.as_raw_handle(), pid) {
            return Err("目标窗口不属于受管游戏进程。".into());
        }
        let owner = Self { handle, pid };
        owner.check(hwnd)?;
        Ok(owner)
    }

    /// 每次读写前拒绝已退出、已销毁或转属其他进程的窗口。
    pub fn check(&self, hwnd: HWND) -> Result<(), String> {
        let mut pid = 0;
        // SAFETY：借用自持句柄并只读窗口状态，所有输出指针在调用期有效。
        let valid = unsafe {
            WaitForSingleObject(self.handle.as_raw_handle(), 0) == WAIT_TIMEOUT
                && IsWindow(hwnd) != 0
                && GetWindowThreadProcessId(hwnd, &mut pid) != 0
                && pid == self.pid
        };
        if valid {
            Ok(())
        } else {
            Err("原游戏窗口或进程已失效。".into())
        }
    }
}
