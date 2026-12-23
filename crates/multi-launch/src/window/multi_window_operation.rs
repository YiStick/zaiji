// 让同一游戏窗口的尺寸、排列和拖动共用操作所有权，重复任务立即退出，避免互相覆盖。
use std::{marker::PhantomData, rc::Rc};
use windows_sys::Win32::{
    Foundation::{CloseHandle, HANDLE, HWND, WAIT_ABANDONED, WAIT_OBJECT_0, WAIT_TIMEOUT},
    System::Threading::{CreateMutexW, ReleaseMutex, WaitForSingleObject},
    UI::WindowsAndMessaging::GetWindowThreadProcessId,
};

/// 只在获得所有权的当前线程释放；名称按游戏进程和窗口区分，也协调多个新版客户端。
pub(crate) struct WindowOperation {
    /// 自行创建的内核互斥句柄；外部游戏窗口仅借用，不关闭游戏句柄。
    handle: HANDLE,
    /// Windows 互斥所有权属于线程，禁止将释放责任转交其他线程。
    _thread: PhantomData<Rc<()>>,
}

impl WindowOperation {
    /// hwnd 必须已由调用方核实为受管主窗口；忙碌时返回错误，不排队重放旧参数。
    pub fn claim(hwnd: HWND) -> Result<Self, String> {
        // pid 只限定互斥名称的进程归属，不作为持久化身份或游戏状态来源。
        let mut pid = 0;
        // SAFETY: hwnd 由调用方核实，pid 指向本次调用期间有效的可写内存。
        if unsafe { GetWindowThreadProcessId(hwnd, &mut pid) } == 0 {
            return Err("游戏窗口已经失效。".into());
        }
        Self::named(&format!(
            "Local\\Zaiji-Window-Operation-{pid}-{}",
            hwnd.addr()
        ))
    }

    /// name 为内部生成的窗口或测试名称；成功获得互斥后返回线程绑定守卫。
    fn named(name: &str) -> Result<Self, String> {
        // wide 是调用期间存活、零结尾的名字；handle 不允许子进程继承。
        let wide: Vec<u16> = name.encode_utf16().chain(Some(0)).collect();
        // SAFETY: 名字缓冲有效，空安全属性使用当前用户默认权限，初始不占有。
        let handle = unsafe { CreateMutexW(std::ptr::null(), 0, wide.as_ptr()) };
        if handle.is_null() {
            return Err(format!(
                "无法协调窗口操作：{}",
                std::io::Error::last_os_error()
            ));
        }
        // SAFETY: handle 是本次取得的有效互斥句柄；零超时不会阻塞游戏或应用线程。
        let status = unsafe { WaitForSingleObject(handle, 0) };
        if status == WAIT_OBJECT_0 || status == WAIT_ABANDONED {
            return Ok(Self {
                handle,
                _thread: PhantomData,
            });
        }
        let error = std::io::Error::last_os_error();
        // SAFETY: 等待没有取得所有权，只关闭本次打开的句柄。
        unsafe { CloseHandle(handle) };
        if status == WAIT_TIMEOUT {
            Err("该窗口正在调整尺寸或位置，请等待当前操作完成。".into())
        } else {
            Err(format!("无法取得窗口操作状态：{error}"))
        }
    }
}

impl Drop for WindowOperation {
    /// 正常返回和错误都由创建线程释放；进程异常结束时由系统处理遗弃互斥。
    fn drop(&mut self) {
        // SAFETY: 只有成功取得所有权才构造守卫，PhantomData 保证不会跨线程移动。
        unsafe {
            ReleaseMutex(self.handle);
            CloseHandle(self.handle);
        }
    }
}

#[cfg(test)]
#[path = "multi_window_operation_tests.rs"]
mod tests;
