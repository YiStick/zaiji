// 复用纯 Rust 多开核心的系统进程快照，检查游戏进程的数据读取权限。
use serde::Serialize;
use std::io;
use windows_sys::Win32::{
    Foundation::CloseHandle,
    System::Threading::{OpenProcess, PROCESS_QUERY_INFORMATION, PROCESS_VM_READ},
};
use zaiji_multi_launch::game_process_ids;

// 档案页检测入口在现有进程结果上附带托管窗口标题。
#[path = "game_client_scan.rs"]
pub(crate) mod scan;

// GameProcess：游戏进程编号、只读权限状态及错误。
#[derive(Serialize)]
pub(crate) struct GameProcess {
    // 进程编号。
    pub(crate) pid: u32,
    // 能否打开只读句柄。
    pub(crate) readable: bool,
    // 访问错误说明。
    pub(crate) error: Option<String>,
    // 当前托管主窗口的可区分标题；新窗口及普通客户端可以没有名称。
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(crate) window_title: Option<String>,
}

// 枚举阴阳师进程并检查只读权限，返回进程列表或错误。
pub(crate) fn list_game_clients() -> Result<Vec<GameProcess>, String> {
    // pids 为本轮快照中的游戏进程，clients 为各进程的读取权限结果。
    let pids = game_process_ids().map_err(|error| format!("无法枚举进程：{error}"))?;
    let mut clients = Vec::new();
    for pid in pids {
        // handle 仅用于检查数据读取权限，error 保存失败时的系统原因。
        // SAFETY: PID 来自当前快照，打开的只读句柄由本函数关闭。
        let handle = unsafe { OpenProcess(PROCESS_QUERY_INFORMATION | PROCESS_VM_READ, 0, pid) };
        let error = if handle.is_null() {
            Some(io::Error::last_os_error().to_string())
        } else {
            // SAFETY: 只关闭本次成功打开且未共享的句柄。
            unsafe { CloseHandle(handle) };
            None
        };
        clients.push(GameProcess {
            pid,
            readable: error.is_none(),
            error,
            window_title: None,
        });
    }
    Ok(clients)
}
