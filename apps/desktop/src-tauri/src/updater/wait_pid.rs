//! 更新自重启单实例衔接：新进程携带 `--wait-pid <old_pid>` 启动，在获取单实例锁前等待旧进程优雅退出。

use std::{path::Path, process::Command};

/// 最长等待旧进程退出的毫秒数（15 秒），避免旧进程异常挂起导致新进程永久阻塞。
const WAIT_PARENT_TIMEOUT_MS: u32 = 15_000;

/// 从命令行参数中解析 `--wait-pid <pid>`（不消费其它业务参数）。
pub(crate) fn parse_wait_pid<I, S>(args: I) -> Option<u32>
where
    I: IntoIterator<Item = S>,
    S: AsRef<str>,
{
    let mut iter = args.into_iter();
    while let Some(arg) = iter.next() {
        if arg.as_ref() == "--wait-pid" {
            return iter.next()?.as_ref().parse::<u32>().ok().filter(|&p| p > 0);
        }
    }
    None
}

/// 若当前进程以 `--wait-pid <pid>` 启动，则以只读 `SYNCHRONIZE` 权限等待旧进程退出（最多 15 秒）。
pub fn wait_for_parent_exit_if_requested() {
    let Some(pid) = parse_wait_pid(std::env::args()) else {
        return;
    };
    if pid == std::process::id() {
        return;
    }
    #[cfg(windows)]
    {
        use windows_sys::Win32::Foundation::CloseHandle;
        use windows_sys::Win32::System::Threading::{
            OpenProcess, PROCESS_SYNCHRONIZE, WaitForSingleObject,
        };
        // SAFETY: 仅申请只读同步权限等待旧版自身进程退出，非空句柄在返回前必定 CloseHandle。
        unsafe {
            let handle = OpenProcess(PROCESS_SYNCHRONIZE, 0, pid);
            if !handle.is_null() {
                let _ = WaitForSingleObject(handle, WAIT_PARENT_TIMEOUT_MS);
                let _ = CloseHandle(handle);
            }
        }
    }
}

/// 启动更新后的主程序并传入当前进程 PID，避免新实例在旧实例释放单实例锁前提前退出。
pub(crate) fn spawn_relaunch_waiting_self(exe_path: &Path) -> Result<(), String> {
    let pid = std::process::id().to_string();
    Command::new(exe_path)
        .arg("--wait-pid")
        .arg(pid)
        .spawn()
        .map_err(|e| format!("无法拉起更新后的客户端：{e}"))?;
    Ok(())
}
