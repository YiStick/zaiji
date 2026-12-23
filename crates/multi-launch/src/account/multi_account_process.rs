// 使用进程创建时间和程序路径核实账号档案占用，防止 PID 复用或客户端重启后重复启动。
use crate::multi_process_identity::{IdentityError, inspect_handle};
use serde::{Deserialize, Serialize};
use windows_sys::Win32::{
    Foundation::{CloseHandle, WAIT_OBJECT_0},
    System::Threading::{
        OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION, PROCESS_TERMINATE, TerminateProcess,
        WaitForSingleObject,
    },
};

// 只保存进程身份，不包含登录凭据。
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct AccountProcess {
    // 系统进程编号，单独使用它不足以确认进程身份。
    pub pid: u32,
    // 创建时间，以 Windows FILETIME 表示。
    pub created: u64,
    // 经系统查询的实际可执行文件路径。
    pub image: String,
    // 启动或恢复时核实的窗口配置标识。
    pub window_id: String,
}

// record 为原进程身份；在同一终止句柄核对时间和路径，通过后只结束该进程，失败返回错误。
pub fn terminate(record: &AccountProcess) -> Result<(), String> {
    unsafe {
        // handle 同时用于身份核对和终止，避免核对后重新打开已复用的 PID。
        let handle = OpenProcess(
            PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_TERMINATE | 0x00100000,
            0,
            record.pid,
        );
        if handle.is_null() {
            // error 保留打开句柄失败的系统原因，只有进程不存在按已退出处理。
            let error = std::io::Error::last_os_error();
            return if error.raw_os_error() == Some(87) {
                Ok(())
            } else {
                Err(format!("无法关闭绑定窗口：{error}"))
            };
        }
        // result 在关闭句柄前保存核对、终止和等待的完整结果。
        let result = (|| {
            // identity 来自当前终止句柄；已退出时不再尝试终止。
            let identity = inspect_handle(handle).map_err(|error| match error {
                IdentityError::Times(_) => "无法核实待关闭进程的创建时间。".to_owned(),
                IdentityError::Image(_) => "无法核实待关闭进程的路径。".to_owned(),
            })?;
            let Some(identity) = identity else {
                return Ok(());
            };
            if !identity.matches(record.created, &record.image) {
                return Err("绑定进程身份已变化，已停止自动关闭。".into());
            }
            if TerminateProcess(handle, 0) == 0 {
                return Err(format!(
                    "绑定窗口关闭失败：{}",
                    std::io::Error::last_os_error()
                ));
            }
            if WaitForSingleObject(handle, 10000) != WAIT_OBJECT_0 {
                return Err("等待绑定窗口退出超时。".into());
            }
            Ok(())
        })();
        CloseHandle(handle);
        result
    }
}

// pid 为进程编号，window_id 为所属配置；返回只读身份，进程不存在返回空，访问失败保留错误。
pub fn inspect(pid: u32, window_id: String) -> Result<Option<AccountProcess>, String> {
    unsafe {
        // handle 只请求查询权限，不能用于终止或修改目标进程。
        let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
        if handle.is_null() {
            // error 区分进程不存在与访问失败，权限错误不能被视为没有占用。
            let error = std::io::Error::last_os_error();
            return if error.raw_os_error() == Some(87) {
                Ok(None)
            } else {
                Err(format!("无法核实账号进程，暂不允许重复启动：{error}"))
            };
        }
        // result 在统一释放句柄后返回，错误提示继续区分时间和程序路径。
        let result = inspect_handle(handle)
            .map_err(|error| match error {
                IdentityError::Times(error) => format!("无法读取进程创建时间：{error}"),
                IdentityError::Image(error) => format!("无法核实游戏程序路径：{error}"),
            })
            .map(|identity| {
                identity.map(|identity| AccountProcess {
                    pid,
                    window_id,
                    image: identity.image,
                    created: identity.created,
                })
            });
        CloseHandle(handle);
        result
    }
}

// record 为已保存身份；只有进程时间和程序路径均匹配才返回仍被占用，查询失败返回错误。
pub fn is_running(record: &AccountProcess) -> Result<bool, String> {
    crate::multi_process_cache::is_running(record)
}
