// 通过受控桥接程序读取指定游戏进程的账号数据（支持全量与 8 域局部 Scope 采集、超时回收与结果即用即焚）。
use crate::{
    launcher_exec::{
        FileCleanupGuard, LauncherWaitOutcome, check_bridge_cooldown, record_bridge_timeout,
        spawn_and_wait_launcher,
    },
    reader_paths::ReaderPaths,
};
use std::{
    collections::HashSet,
    path::{Path, PathBuf},
    process::Command,
    sync::{Mutex, OnceLock},
    time::Duration,
};

#[path = "live_reader_result.rs"]
mod result;

pub(crate) use result::{LivePlayer, read_result_with_avatar_dir};
#[cfg(test)]
pub(crate) use result::{read_result, read_result_with_scopes};

#[cfg(test)]
#[path = "live_reader_scopes_tests.rs"]
mod scopes_tests;
#[cfg(test)]
#[path = "live_reader_tests.rs"]
mod tests;

const SINGLE_READ_TIMEOUT: Duration = Duration::from_secs(45);

/// 允许的 8 大只读数据采集域白名单（与 `@zaiji/game-assets` EIGHT_SYNC_SCOPES 严格一致）。
#[rustfmt::skip]
pub(crate) const ALLOWED_READ_SCOPES: [&str; 8] = [
    "profile", "resources", "shikigami", "souls", "presets", "realm", "cosmetics", "activity",
];

/// 校验并去重可选的局部采集域集合；缺省或覆盖全部 8 域时归一为 `None`（全量读取）。
pub(crate) fn normalize_read_scopes(
    scopes: Option<Vec<String>>,
) -> Result<Option<Vec<String>>, String> {
    let Some(raw_list) = scopes else {
        return Ok(None);
    };
    if raw_list.is_empty() {
        return Err("局部读取域列表不能为空。".into());
    }
    let mut normalized: Vec<String> = Vec::new();
    for raw in raw_list {
        let trimmed = raw.trim();
        if !ALLOWED_READ_SCOPES.contains(&trimmed) {
            return Err(format!("不支持的局部读取数据域：{trimmed}"));
        }
        if !normalized.iter().any(|existing| existing == trimmed) {
            normalized.push(trimmed.to_owned());
        }
    }
    if normalized.len() == ALLOWED_READ_SCOPES.len() {
        return Ok(None);
    }
    Ok(Some(normalized))
}

/// 进程级并发读取互斥集合，防止单窗与批量读取并发踩踏同一 PID 的 `scopes`/`result` 文件。
static ACTIVE_READ_PIDS: OnceLock<Mutex<HashSet<u32>>> = OnceLock::new();

/// RAII 进程读取锁：确保单窗或批量任务退出时释放所有已锁 PID。
pub(crate) struct PidReadGuard(Vec<u32>);

impl Drop for PidReadGuard {
    fn drop(&mut self) {
        if let Ok(mut set) = ACTIVE_READ_PIDS
            .get_or_init(|| Mutex::new(HashSet::new()))
            .lock()
        {
            for pid in &self.0 {
                set.remove(pid);
            }
        }
    }
}

/// 原子占用一组 PID 的读取锁；任一 PID 正在读取时整体拒绝，避免并发踩踏。
pub(crate) fn acquire_read_pids(pids: &[u32]) -> Result<PidReadGuard, String> {
    let mut set = ACTIVE_READ_PIDS
        .get_or_init(|| Mutex::new(HashSet::new()))
        .lock()
        .map_err(|_| "读取互斥状态不可用。".to_string())?;
    for &pid in pids {
        if set.contains(&pid) {
            return Err(format!("游戏进程 {pid} 正在执行读取，请稍候完成后再试。"));
        }
    }
    for &pid in pids {
        set.insert(pid);
    }
    Ok(PidReadGuard(pids.to_vec()))
}

struct ScopesFileGuard(PathBuf);

impl Drop for ScopesFileGuard {
    fn drop(&mut self) {
        let _ = std::fs::remove_file(&self.0);
    }
}

fn write_scopes_request_file(
    root: &Path,
    pid: u32,
    scopes: Option<&[String]>,
) -> Result<ScopesFileGuard, String> {
    let req_path = root.join(format!("scopes-{pid}.json"));
    match scopes {
        Some(list) => {
            let payload = serde_json::json!({ "pid": pid, "scopes": list });
            std::fs::write(&req_path, payload.to_string().as_bytes())
                .map_err(|err| format!("写入局部读取域请求失败：{err}"))?;
        }
        None => {
            let _ = std::fs::remove_file(&req_path);
        }
    }
    Ok(ScopesFileGuard(req_path))
}

/// 供后端内部及命令层调用的异步账号读取核心实现。
pub(crate) async fn read_live_player_for_pid(
    pid: u32,
    scopes: Option<Vec<String>>,
) -> Result<LivePlayer, String> {
    let clean_scopes = normalize_read_scopes(scopes)?;
    tauri::async_runtime::spawn_blocking(move || {
        read_live_player_blocking(pid, clean_scopes.as_deref())
    })
    .await
    .map_err(|e| e.to_string())?
}

/// 异步执行账号读取；仅允许主工作台窗口发起，`scopes` 缺省时全量读取。
#[tauri::command]
pub(crate) async fn read_live_player(
    window: tauri::WebviewWindow,
    pid: u32,
    scopes: Option<Vec<String>>,
) -> Result<LivePlayer, String> {
    crate::window_acl::require_main_window(&window)?;
    read_live_player_for_pid(pid, scopes).await
}

fn read_live_player_blocking(pid: u32, scopes: Option<&[String]>) -> Result<LivePlayer, String> {
    // 锁序：_pid_guard 最先声明（最后 Drop），确保 _cleanup_guard 在释放 PID 互斥锁前删完本次结果碎片。
    let _pid_guard = acquire_read_pids(&[pid])?;
    let verified = crate::reader_paths::verify_onmyoji_process(pid)?;
    check_bridge_cooldown(&verified)?;
    let ReaderPaths {
        root,
        avatars_dir,
        launcher,
        live_agent: agent,
        ..
    } = ReaderPaths::current()?;
    if !launcher.is_file() || !agent.is_file() {
        return Err("实时读取组件不存在，请先编译桥接程序。".into());
    }
    let output = root.join(format!("result-{pid}.json"));
    let launch_log = root.join(format!("launch-{pid}.txt"));
    let _ = std::fs::remove_file(&output);
    let _ = std::fs::remove_file(&launch_log);
    let _cleanup_guard = FileCleanupGuard(vec![output.clone(), launch_log.clone()]);
    let _scopes_guard = write_scopes_request_file(&root, pid, scopes)?;
    let mut cmd = Command::new(&launcher);
    cmd.arg(pid.to_string()).arg(&agent);
    if let Some(list) = scopes {
        cmd.arg("--scopes").arg(list.join(","));
    }
    cmd.arg("--data-dir")
        .arg(&root)
        .arg("--expected-created")
        .arg(verified.created.to_string())
        .arg("--expected-image")
        .arg(&verified.image);
    match spawn_and_wait_launcher(&mut cmd, SINGLE_READ_TIMEOUT)? {
        LauncherWaitOutcome::TimedOut { .. } => {
            record_bridge_timeout(&verified);
            Err("读取超时，请检查游戏状态。".into())
        }
        LauncherWaitOutcome::Exited { status, stderr } => {
            if !status.success() {
                let file_details = std::fs::read_to_string(&launch_log).unwrap_or_default();
                let stderr_text = String::from_utf8_lossy(&stderr);
                let details = if !file_details.trim().is_empty() {
                    file_details.trim().to_owned()
                } else {
                    stderr_text.trim().to_owned()
                };
                return Err(format!("读取组件失败：{details}。{}", result::VERSION_HINT));
            }
            drop(_scopes_guard);
            result::read_result_with_scopes(pid, &output, None, Some(&avatars_dir), scopes)
        }
    }
}
