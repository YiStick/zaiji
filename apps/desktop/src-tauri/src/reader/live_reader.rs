// 通过受控桥接程序读取指定游戏进程的账号数据（支持全量与 8 域局部 Scope 采集）。
use crate::reader_paths::ReaderPaths;
use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};
use windows_sys::Win32::Foundation::{CloseHandle, WAIT_OBJECT_0};
use windows_sys::Win32::System::Threading::{GetExitCodeProcess, WaitForSingleObject};
use windows_sys::Win32::UI::Shell::{SEE_MASK_NOCLOSEPROCESS, SHELLEXECUTEINFOW, ShellExecuteExW};
use windows_sys::Win32::UI::WindowsAndMessaging::SW_HIDE;

#[path = "live_reader_result.rs"]
mod result;

#[cfg(test)]
pub(crate) use result::read_result;
pub(crate) use result::{LivePlayer, read_result_with_avatar_dir};

// 读取结果校验的离线测试，不连接真实游戏进程。
#[cfg(test)]
#[path = "live_reader_tests.rs"]
mod tests;

/// 允许的 8 大只读数据采集域白名单（与 `@zaiji/game-assets` EIGHT_SYNC_SCOPES 严格一致）。
pub(crate) const ALLOWED_READ_SCOPES: [&str; 8] = [
    "profile",
    "resources",
    "shikigami",
    "souls",
    "presets",
    "realm",
    "cosmetics",
    "activity",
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

/// `scopes-{pid}.json` 生命周期守卫：无论 UAC 取消、超时或异常退出均自动清理，防止污染后续全量读取。
struct ScopesFileGuard(PathBuf);

impl Drop for ScopesFileGuard {
    fn drop(&mut self) {
        let _ = std::fs::remove_file(&self.0);
    }
}

/// 将本次局部采集域请求写入运行数据目录 `scopes-{pid}.json`，并返回离开作用域自动清理的守卫。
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

/// 异步执行账号读取；`scopes` 缺省时全量读取，传入子集时按域局部采集。
#[tauri::command]
pub(crate) async fn read_live_player(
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

// 以管理员权限运行桥接程序并验证输出；pid 为目标游戏进程。
fn read_live_player_blocking(pid: u32, scopes: Option<&[String]>) -> Result<LivePlayer, String> {
    use std::os::windows::ffi::OsStrExt;
    let _pid_guard = acquire_read_pids(&[pid])?;
    let verified = crate::reader_paths::verify_onmyoji_process(pid)?;
    // root 为请求结果目录，avatars_dir 为头像缓存目录，launcher 与 agent 为读取组件。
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
    let _scopes_guard = write_scopes_request_file(&root, pid, scopes)?;
    let output = root.join(format!("result-{pid}.json"));
    let before = std::fs::metadata(&output).and_then(|m| m.modified()).ok();
    let wide = |s: &std::ffi::OsStr| -> Vec<u16> { s.encode_wide().chain(Some(0)).collect() };
    let quote = '"';
    let exe = wide(launcher.as_os_str());
    let verb = wide(std::ffi::OsStr::new("runas"));
    let scopes_arg = scopes
        .map(|list| format!(" --scopes {}", list.join(",")))
        .unwrap_or_default();
    let params = wide(std::ffi::OsStr::new(&format!(
        "{pid} {quote}{}{quote}{scopes_arg} --data-dir {quote}{}{quote} --expected-created {} --expected-image {quote}{}{quote}",
        agent.display(),
        root.display(),
        verified.created,
        verified.image
    )));
    // SAFETY: SHELLEXECUTEINFOW 与所有 UTF-16 结尾指针在本调用栈内全程有效；返回的 hProcess 非空后必经 CloseHandle 关闭。
    unsafe {
        // info：Windows 启动参数与返回句柄。
        let mut info: SHELLEXECUTEINFOW = std::mem::zeroed();
        info.cbSize = std::mem::size_of::<SHELLEXECUTEINFOW>() as u32;
        info.fMask = SEE_MASK_NOCLOSEPROCESS;
        info.lpVerb = verb.as_ptr();
        info.lpFile = exe.as_ptr();
        info.lpParameters = params.as_ptr();
        info.nShow = SW_HIDE;
        if ShellExecuteExW(&mut info) == 0 {
            return Err(format!(
                "无法启动管理员读取组件：{}",
                std::io::Error::last_os_error()
            ));
        }
        if info.hProcess.is_null() {
            return Err("未能获取读取组件状态".into());
        }
        // wait、exit：启动器等待状态与退出码。
        let wait = WaitForSingleObject(info.hProcess, 45000);
        let mut exit = 1u32;
        if wait == WAIT_OBJECT_0 {
            GetExitCodeProcess(info.hProcess, &mut exit);
        }
        CloseHandle(info.hProcess);
        if wait != WAIT_OBJECT_0 {
            return Err("读取超时，请检查游戏状态。".into());
        }
        if exit != 0 {
            // details：桥接程序记录的错误信息。
            let details =
                std::fs::read_to_string(root.join(format!("launch-{pid}.txt"))).unwrap_or_default();
            return Err(format!("读取组件失败：{details}。{}", result::VERSION_HINT));
        }
    }
    drop(_scopes_guard);
    read_result_with_avatar_dir(pid, &output, before, Some(&avatars_dir))
}
