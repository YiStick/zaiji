//! Windows 进程隔离与作业脱离统一启动模块。
//!
//! 负责为多开游戏进程与长期后台监护进程统一组装创建标志、切断标准流句柄继承，
//! 并优先请求脱离父进程 Windows Job Object；当宿主作业禁止 breakaway 返回
//! `ERROR_ACCESS_DENIED` 时自动降级重试，避免父进程重启、强关或更新时连带关闭子进程。
use crate::multi_launch_options::{LaunchPriority, priority_creation_flag};
use std::{
    io,
    os::windows::process::CommandExt,
    process::{Child, Command, Stdio},
};
use windows_sys::Win32::{
    Foundation::ERROR_ACCESS_DENIED as WIN32_ERROR_ACCESS_DENIED,
    System::Threading::{
        CREATE_BREAKAWAY_FROM_JOB as WIN32_CREATE_BREAKAWAY_FROM_JOB,
        CREATE_NEW_PROCESS_GROUP as WIN32_CREATE_NEW_PROCESS_GROUP,
        CREATE_NO_WINDOW as WIN32_CREATE_NO_WINDOW, DETACHED_PROCESS as WIN32_DETACHED_PROCESS,
    },
};

/// 新建独立进程组（`0x0000_0200`），阻断父进程控制台信号向子进程传播。
pub const CREATE_NEW_PROCESS_GROUP: u32 = WIN32_CREATE_NEW_PROCESS_GROUP;
/// 脱离父进程控制台会话（`0x0000_0008`），防止控制台关闭连带终止子进程。
pub const DETACHED_PROCESS: u32 = WIN32_DETACHED_PROCESS;
/// 后台无窗口创建标志（`0x0800_0000`），防止辅助守护进程弹出控制台黑窗。
pub const CREATE_NO_WINDOW: u32 = WIN32_CREATE_NO_WINDOW;
/// 请求脱离当前宿主 Windows Job Object（`0x0100_0000`），避免父作业销毁时连杀子进程。
pub const CREATE_BREAKAWAY_FROM_JOB: u32 = WIN32_CREATE_BREAKAWAY_FROM_JOB;
/// Windows 权限拒绝错误码（`5`）；受限宿主作业禁止 breakaway 时 `CreateProcess` 返回该码。
pub const ERROR_ACCESS_DENIED: i32 = WIN32_ERROR_ACCESS_DENIED as i32;

/// 一次性组装游戏客户端的 Win32 创建标志位（进程组隔离 + 脱离控制台 + 优先级 + 可选作业脱离）。
///
/// 通过单次位运算合并优先级与隔离标志，彻底避免多次调用 `Command::creation_flags` 互相覆盖。
pub const fn game_creation_flags(priority: LaunchPriority, breakaway: bool) -> u32 {
    let breakaway_flag = if breakaway {
        CREATE_BREAKAWAY_FROM_JOB
    } else {
        0
    };
    CREATE_NEW_PROCESS_GROUP | DETACHED_PROCESS | priority_creation_flag(priority) | breakaway_flag
}

/// 一次性组装后台监护进程的 Win32 创建标志位（无窗口 + 独立进程组 + 可选作业脱离）。
pub const fn background_creation_flags(breakaway: bool) -> u32 {
    let breakaway_flag = if breakaway {
        CREATE_BREAKAWAY_FROM_JOB
    } else {
        0
    };
    CREATE_NO_WINDOW | CREATE_NEW_PROCESS_GROUP | breakaway_flag
}

/// 以作业脱离与句柄解绑方式拉起多开游戏进程。
///
/// 始终将 stdin/stdout/stderr 设为 `Stdio::null()`；首次尝试携带 `CREATE_BREAKAWAY_FROM_JOB`，
/// 若受限宿主 Job 返回 `ERROR_ACCESS_DENIED`，自动降级为保留进程组/控制台隔离与优先级重试一次。
pub fn spawn_detached_game(command: &mut Command, priority: LaunchPriority) -> io::Result<Child> {
    spawn_detached_with_flags(
        command,
        game_creation_flags(priority, true),
        game_creation_flags(priority, false),
    )
}

/// 以作业脱离与句柄解绑方式拉起后台监护进程（如 `--audio-recovery-watch`）。
///
/// 始终切断标准流句柄继承并隐藏窗口；若受限宿主 Job 拒绝 breakaway，则自动降级重试一次。
pub fn spawn_detached_background(command: &mut Command) -> io::Result<Child> {
    spawn_detached_with_flags(
        command,
        background_creation_flags(true),
        background_creation_flags(false),
    )
}

/// 切断即将拉起子进程的标准输入、标准输出与标准错误句柄继承。
fn detach_stdio(command: &mut Command) {
    command
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
}

/// 判断启动错误是否为宿主作业拒绝 `CREATE_BREAKAWAY_FROM_JOB` 导致的 `ERROR_ACCESS_DENIED`。
pub(crate) fn is_breakaway_denied(error: &io::Error) -> bool {
    error.raw_os_error() == Some(ERROR_ACCESS_DENIED)
}

/// 通用“优先带 breakaway 拉起，遇 `ERROR_ACCESS_DENIED` 降级重试一次”调度骨架。
///
/// 独立抽取纯回调逻辑，便于单元测试精确覆盖降级分支与非权限错误直透边界。
pub(crate) fn spawn_with_retry<T>(
    primary_flags: u32,
    fallback_flags: u32,
    mut launcher: impl FnMut(u32) -> io::Result<T>,
) -> io::Result<T> {
    match launcher(primary_flags) {
        Ok(child) => Ok(child),
        Err(error) if primary_flags != fallback_flags && is_breakaway_denied(&error) => {
            launcher(fallback_flags)
        }
        Err(error) => Err(error),
    }
}

/// 统一执行标准流解绑与两段式标志拉起，保证每次尝试都一次性写入完整 `creation_flags`。
fn spawn_detached_with_flags(
    command: &mut Command,
    primary_flags: u32,
    fallback_flags: u32,
) -> io::Result<Child> {
    detach_stdio(command);
    spawn_with_retry(primary_flags, fallback_flags, |flags| {
        command.creation_flags(flags);
        command.spawn()
    })
}

#[cfg(test)]
#[path = "multi_launch_detach_tests.rs"]
mod tests;
