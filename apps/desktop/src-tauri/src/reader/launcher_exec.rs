// 读取启动器进程执行、桥接超时冷却熔断与结果文件清理重导出。
#[path = "reader_cleanup.rs"]
mod cleanup;

pub(crate) use cleanup::{
    FileCleanupGuard, is_strict_uuid, prepare_and_sweep_reader_dirs, spawn_batch_launcher,
};
#[cfg(test)]
pub(crate) use cleanup::{sweep_stale_batch_temp_dirs, sweep_stale_reader_results_with};

use std::{
    collections::HashMap,
    io::Read,
    os::windows::process::CommandExt,
    process::{Child, Command, ExitStatus, Stdio},
    sync::{Mutex, OnceLock},
    thread,
    time::{Duration, Instant},
};
use zaiji_multi_launch::AccountProcess;

pub(crate) const CREATE_NO_WINDOW_FLAG: u32 = 0x0800_0000;
const STDERR_CAP_BYTES: u64 = 65_536;
const BRIDGE_TIMEOUT_COOLDOWN: Duration = Duration::from_secs(60);

static TIMEOUT_COOLDOWNS: OnceLock<Mutex<HashMap<(u32, u64), Instant>>> = OnceLock::new();

/// 启动器子进程有界等待结果。
pub(crate) enum LauncherWaitOutcome {
    Exited {
        status: ExitStatus,
        stderr: Vec<u8>,
    },
    TimedOut {
        #[allow(dead_code)]
        launcher_exited: bool,
    },
}

/// 检查目标游戏 `(pid, created)` 是否处于桥接超时冷却窗口，防止对未响应游戏高频重复分配远端页。
pub(crate) fn check_bridge_cooldown(process: &AccountProcess) -> Result<(), String> {
    let mut map = TIMEOUT_COOLDOWNS
        .get_or_init(|| Mutex::new(HashMap::new()))
        .lock()
        .map_err(|_| "读取冷却状态不可用。".to_string())?;
    let now = Instant::now();
    map.retain(|_, until| *until > now);
    if let Some(until) = map.get(&(process.pid, process.created)) {
        let secs = until.saturating_duration_since(now).as_secs().max(1);
        return Err(format!(
            "游戏进程 {} 刚发生读取响应超时，为保护游戏稳定请确认窗口恢复响应并在 {secs} 秒后重试。",
            process.pid
        ));
    }
    Ok(())
}

/// 为发生桥接超时的游戏 `(pid, created)` 登记冷却熔断（测试可传入自定义时长）。
pub(crate) fn record_bridge_timeout_with(process: &AccountProcess, duration: Duration) {
    if let Ok(mut map) = TIMEOUT_COOLDOWNS
        .get_or_init(|| Mutex::new(HashMap::new()))
        .lock()
    {
        let now = Instant::now();
        map.retain(|_, until| *until > now);
        map.insert((process.pid, process.created), now + duration);
    }
}

/// 为发生桥接超时的目标游戏进程记录标准 60 秒冷却窗口。
pub(crate) fn record_bridge_timeout(process: &AccountProcess) {
    record_bridge_timeout_with(process, BRIDGE_TIMEOUT_COOLDOWN);
}

/// 仅终止我们自身派生的 `zaiji-live-launcher.exe` 子进程并最多等待 `wait_limit` 确认其退出（绝不触碰任何游戏进程）。
pub(crate) fn terminate_and_wait_launcher(child: &mut Child, wait_limit: Duration) -> bool {
    let _ = child.kill();
    let deadline = Instant::now() + wait_limit;
    loop {
        if let Ok(Some(_)) = child.try_wait() {
            return true;
        }
        if Instant::now() >= deadline {
            return matches!(child.try_wait(), Ok(Some(_)));
        }
        thread::sleep(Duration::from_millis(40));
    }
}

/// 后台异步排空子进程 `stderr` 管道（上限 64 KiB），防止日志写满管道死锁。
pub(crate) fn spawn_stderr_drain(child: &mut Child) -> Option<thread::JoinHandle<Vec<u8>>> {
    child.stderr.take().map(|stderr| {
        thread::spawn(move || {
            let mut buf = Vec::new();
            let _ = stderr.take(STDERR_CAP_BYTES).read_to_end(&mut buf);
            buf
        })
    })
}

/// 以无窗口继承令牌方式拉起 `zaiji-live-launcher.exe`，并发排空 `stderr` 并执行有界超时回收。
pub(crate) fn spawn_and_wait_launcher(
    cmd: &mut Command,
    timeout: Duration,
) -> Result<LauncherWaitOutcome, String> {
    let mut child = cmd
        .creation_flags(CREATE_NO_WINDOW_FLAG)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|err| format!("无法启动读取桥接组件：{err}"))?;
    let stderr_handle = spawn_stderr_drain(&mut child);
    let deadline = Instant::now() + timeout;
    loop {
        if let Some(status) = child.try_wait().map_err(|err| err.to_string())? {
            let stderr = stderr_handle
                .and_then(|h| h.join().ok())
                .unwrap_or_default();
            return Ok(LauncherWaitOutcome::Exited { status, stderr });
        }
        if Instant::now() >= deadline {
            let launcher_exited = terminate_and_wait_launcher(&mut child, Duration::from_secs(2));
            if launcher_exited && let Some(h) = stderr_handle {
                let _ = h.join();
            }
            return Ok(LauncherWaitOutcome::TimedOut { launcher_exited });
        }
        thread::sleep(Duration::from_millis(80));
    }
}
