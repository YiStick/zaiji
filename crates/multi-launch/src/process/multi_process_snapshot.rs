//! 系统进程快照枚举：纯 Win32 ToolHelp 只读查询，供多开核心与客户端检测共用。

use std::{
    ffi::OsString,
    io,
    os::windows::{
        ffi::OsStringExt,
        io::{AsRawHandle, FromRawHandle, OwnedHandle},
    },
};
use windows_sys::Win32::{
    Foundation::{ERROR_NO_MORE_FILES, INVALID_HANDLE_VALUE},
    System::Diagnostics::ToolHelp::{
        CreateToolhelp32Snapshot, PROCESSENTRY32W, Process32FirstW, Process32NextW,
        TH32CS_SNAPPROCESS,
    },
};

/// 进程快照条目，仅提供 PID 与可执行文件名，不打开目标进程句柄。
#[derive(Clone, Debug)]
pub struct ProcessEntry {
    /// 快照生成时的系统进程编号。
    pub pid: u32,
    /// 系统返回的可执行文件名，空白或缺少终止符时为空。
    pub image_name: Option<OsString>,
}

/// 返回一次完整的系统进程快照，无需打开候选进程的句柄。
pub fn process_snapshot() -> io::Result<Vec<ProcessEntry>> {
    // raw 为本次进程列表快照，失败时系统返回无效句柄。
    // SAFETY: 只请求系统进程列表，PID 参数按此标志传零。
    let raw = unsafe { CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) };
    if raw == INVALID_HANDLE_VALUE {
        return Err(io::Error::last_os_error());
    }
    // SAFETY: 成功返回的快照句柄由本函数独占，交给 OwnedHandle 关闭。
    let snapshot = unsafe { OwnedHandle::from_raw_handle(raw) };
    // entry 接收单个进程的信息，entries 仅保留查询所需的字段。
    let mut entry = PROCESSENTRY32W {
        dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32,
        ..Default::default()
    };
    let mut entries = Vec::new();
    // SAFETY: 快照在读取期间有效，entry 已填写 Win32 结构体大小。
    if unsafe { Process32FirstW(snapshot.as_raw_handle(), &mut entry) } == 0 {
        return Err(io::Error::last_os_error());
    }
    loop {
        // image_name 保留原生文件名。无有效名称的条目仍须保留其 PID。
        let image_name = entry
            .szExeFile
            .iter()
            .position(|&unit| unit == 0)
            .filter(|&length| length > 0)
            .map(|length| OsString::from_wide(&entry.szExeFile[..length]));
        entries.push(ProcessEntry {
            pid: entry.th32ProcessID,
            image_name,
        });
        // SAFETY: 复用当前有效的快照句柄和同一块输出缓冲区。
        if unsafe { Process32NextW(snapshot.as_raw_handle(), &mut entry) } == 0 {
            // error 只有在系统报告枚举结束时才允许返回目前收集的条目。
            let error = io::Error::last_os_error();
            return if error.raw_os_error() == Some(ERROR_NO_MORE_FILES as i32) {
                Ok(entries)
            } else {
                Err(error)
            };
        }
    }
}

/// 返回当前快照中全部桌面版阴阳师（`onmyoji.exe` / `onmyoji_future.exe`）进程编号。
pub fn game_process_ids() -> io::Result<Vec<u32>> {
    let entries = process_snapshot()?;
    Ok(entries
        .into_iter()
        .filter(|entry| {
            entry.image_name.as_deref().is_some_and(|name| {
                name.eq_ignore_ascii_case("onmyoji.exe")
                    || name.eq_ignore_ascii_case("onmyoji_future.exe")
            })
        })
        .map(|entry| entry.pid)
        .collect())
}

/// 判断本机当前是否存在运行中的阴阳师客户端进程。
pub fn has_running_game_clients() -> Result<bool, String> {
    game_process_ids()
        .map(|pids| !pids.is_empty())
        .map_err(|error| format!("无法枚举进程：{error}"))
}
