//! 按实例目录只读判定是否有运行中阴阳师进程占用目标目录，避免跨实例误拦资源同步。

use crate::{
    multi_account_process,
    multi_process_marker::{canonical_text, normalize_windows_path},
    multi_process_peb::{PebReadOutcome, inspect_peb},
    multi_process_snapshot::process_snapshot,
};
use std::path::Path;

/// 判断规范化后的进程工作目录是否落入目标实例目录或其子目录。
pub(crate) fn path_uses_instance(target_norm: &str, cwd_norm: &str) -> bool {
    if target_norm.is_empty() || cwd_norm.is_empty() {
        return false;
    }
    cwd_norm == target_norm || cwd_norm.starts_with(&format!("{target_norm}\\"))
}

/// 判断进程映像名是否为桌面版阴阳师客户端。
fn is_game_executable(name: Option<&std::ffi::OsStr>) -> bool {
    name.and_then(|value| value.to_str()).is_some_and(|value| {
        value.eq_ignore_ascii_case("onmyoji.exe")
            || value.eq_ignore_ascii_case("onmyoji_future.exe")
    })
}

/// 将 PEB 读取到的工作目录文本规范化为大小写无关的标准路径。
fn normalize_cwd(raw: &str) -> String {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return String::new();
    }
    normalize_windows_path(&canonical_text(Path::new(trimmed)))
}

/// 在可注入的身份与 PEB 读取器上判断目标实例是否被任一候选游戏进程占用。
/// 只要存在无法证实未占用该目录的存活游戏进程（权限不足、异架构、读取失败或缺少工作目录），一律保守返回 `true`。
pub(crate) fn check_processes_with<FI, FP>(
    target_norm: &str,
    pids: &[u32],
    mut inspect_id: FI,
    mut inspect_peb_fn: FP,
) -> bool
where
    FI: FnMut(u32) -> Result<Option<(u64, String)>, String>,
    FP: FnMut(u32, u64, &str) -> PebReadOutcome,
{
    for &pid in pids {
        let (created, image) = match inspect_id(pid) {
            Ok(Some(identity)) => identity,
            Ok(None) => continue,
            Err(_) => return true,
        };
        match inspect_peb_fn(pid, created, &image) {
            PebReadOutcome::Exited => continue,
            PebReadOutcome::Ok(peb) => match peb.current_dir.as_deref() {
                Some(cwd) if !cwd.trim().is_empty() => {
                    let cwd_norm = normalize_cwd(cwd);
                    if cwd_norm.is_empty() || path_uses_instance(target_norm, &cwd_norm) {
                        return true;
                    }
                }
                _ => return true,
            },
            PebReadOutcome::AccessDenied
            | PebReadOutcome::UnsupportedArch
            | PebReadOutcome::Failed(_) => return true,
        }
    }
    false
}

/// 只读检查当前系统是否有阴阳师游戏进程正在使用 `instance` 目录。
/// 无任何游戏运行时零句柄直返 `false`；有无法只读查证的游戏进程时保守返回 `true`。
pub(crate) fn is_instance_in_use(instance: &Path) -> Result<bool, String> {
    let entries = process_snapshot().map_err(|error| format!("无法枚举进程：{error}"))?;
    let pids: Vec<u32> = entries
        .into_iter()
        .filter(|entry| is_game_executable(entry.image_name.as_deref()))
        .map(|entry| entry.pid)
        .collect();
    if pids.is_empty() {
        return Ok(false);
    }
    let target_norm = normalize_windows_path(&canonical_text(instance));
    Ok(check_processes_with(
        &target_norm,
        &pids,
        |pid| {
            multi_account_process::inspect(pid, String::new())
                .map(|found| found.map(|item| (item.created, item.image)))
        },
        inspect_peb,
    ))
}

#[cfg(test)]
#[path = "multi_instance_occupancy_tests.rs"]
mod tests;
