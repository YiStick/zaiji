// 读取结果目录防联接初始化、UUID 严格校验与启动期陈旧结果/身份文件/半成品临时文件扫除。
use crate::{launcher_exec::CREATE_NO_WINDOW_FLAG, protocol_utils::is_symlink_or_reparse};
use std::{
    fs,
    os::windows::process::CommandExt,
    path::{Path, PathBuf},
    process::{Child, Command, Stdio},
    time::{Duration, SystemTime},
};
use zaiji_multi_launch::storage::safe_remove::safe_remove_tree;

const STALE_BATCH_TEMP_MAX_AGE: Duration = Duration::from_secs(600);
const STALE_TEMP_FILE_MAX_AGE: Duration = Duration::from_secs(120);
const PERSISTENT_LOCK_FILES: [&str; 2] = [
    "identity-reader.lock",
    crate::location_bridge::LOCATION_BRIDGE_LOCK_FILE,
];

/// 复核启动器编译期 SHA-256 与受锁父目录归属（外层 `ReaderPaths::runtime_pin` 持续保活目录锚定锁与启动器只读锁直至批量子进程退出）并拉起批量读取器。
pub(crate) fn spawn_batch_launcher(
    launcher: &Path,
    agent: &Path,
    dir: &Path,
    targets_file: &Path,
    root: &Path,
) -> Result<Child, String> {
    let _launcher_lock = crate::reader_paths::ReaderPaths::lock_verified_launcher(launcher)?;
    Command::new(launcher)
        .arg("--batch")
        .arg(agent)
        .arg(dir)
        .arg("--targets-file")
        .arg(targets_file)
        .arg("--data-dir")
        .arg(root)
        .creation_flags(CREATE_NO_WINDOW_FLAG)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("无法启动批量读取器：{e}"))
}

/// 消费后临时结果与请求文件的 RAII 清理守卫（须在进程互斥锁之后声明以保证锁内删除）。
pub(crate) struct FileCleanupGuard(pub(crate) Vec<PathBuf>);

impl Drop for FileCleanupGuard {
    fn drop(&mut self) {
        for path in &self.0 {
            let _ = fs::remove_file(path);
        }
    }
}

/// 校验标准 36 位 `8-4-4-4-12` 十六进制 UUID 字符串。
pub(crate) fn is_strict_uuid(raw: &str) -> bool {
    raw.len() == 36
        && raw.bytes().enumerate().all(|(idx, b)| match idx {
            8 | 13 | 18 | 23 => b == b'-',
            _ => b.is_ascii_hexdigit(),
        })
}

fn extract_artifact_pid(file_name: &str) -> Option<u32> {
    for (prefix, suffix) in [
        ("result-", ".json"),
        ("launch-", ".txt"),
        ("scopes-", ".json"),
        ("identity-request-", ".json"),
        ("identity-result-", ".json"),
        ("identity-", ".lock"),
        ("location-request-", ".json"),
        ("location-result-", ".json"),
        ("location-", ".lock"),
    ] {
        if let Some(mid) = file_name
            .strip_prefix(prefix)
            .and_then(|s| s.strip_suffix(suffix))
            && let Ok(pid) = mid.parse::<u32>()
        {
            return Some(pid);
        }
    }
    None
}

/// 判断 `.tmp` / `.part` 半成品文件是否可安全清扫（提取出存活游戏 PID 且未满 120s 时保留，其余清扫）。
fn should_sweep_partial_file<F>(file_name: &str, meta: &fs::Metadata, is_live_game: &mut F) -> bool
where
    F: FnMut(u32) -> bool,
{
    let lower = file_name.to_ascii_lowercase();
    if !(lower.ends_with(".tmp") || lower.ends_with(".part")) {
        return false;
    }
    let embedded_pid = [
        "result-",
        "launch-",
        "scopes-",
        "identity-request-",
        "identity-result-",
        "location-request-",
        "location-result-",
    ]
    .into_iter()
    .find_map(|prefix| file_name.strip_prefix(prefix))
    .and_then(|rest| rest.split(['.', '-']).next())
    .and_then(|digits| digits.parse::<u32>().ok());
    if let Some(pid) = embedded_pid {
        if !is_live_game(pid) {
            return true;
        }
        return meta
            .modified()
            .ok()
            .and_then(|mtime| SystemTime::now().duration_since(mtime).ok())
            .is_some_and(|age| age >= STALE_TEMP_FILE_MAX_AGE);
    }
    true
}

/// 校验并创建无受禁重解析点的读取结果目录，随后清理已退出进程的残留结果/身份碎片与陈旧批量目录。
pub(crate) fn prepare_and_sweep_reader_dirs(results_root: &Path) -> Result<(), String> {
    crate::win_security::ensure_safe_local_dir(results_root)?;
    sweep_stale_reader_results_with(results_root, |pid| {
        crate::reader_paths::verify_onmyoji_process(pid).is_ok()
    });
    sweep_stale_batch_temp_dirs(
        &results_root.join(crate::batch_reader::io::BATCH_JOBS_SUBDIR),
        STALE_BATCH_TEMP_MAX_AGE,
    );
    sweep_stale_batch_temp_dirs(&std::env::temp_dir(), STALE_BATCH_TEMP_MAX_AGE);
    Ok(())
}

/// 清理 `reader-results/` 下所有对应 PID 已退出的读取/身份/定位残留文件以及孤儿 `.tmp`/`.part` 半成品。
pub(crate) fn sweep_stale_reader_results_with<F>(results_root: &Path, mut is_live_game: F)
where
    F: FnMut(u32) -> bool,
{
    let Ok(entries) = fs::read_dir(results_root) else {
        return;
    };
    for entry in entries.flatten() {
        let name = entry.file_name();
        let Some(text) = name.to_str() else { continue };
        if PERSISTENT_LOCK_FILES
            .iter()
            .any(|keep| text.eq_ignore_ascii_case(keep))
        {
            continue;
        }
        let path = entry.path();
        let Ok(meta) = fs::symlink_metadata(&path) else {
            continue;
        };
        if !meta.is_file() || is_symlink_or_reparse(&meta) {
            continue;
        }
        let should_delete = if let Some(pid) = extract_artifact_pid(text) {
            !is_live_game(pid)
        } else {
            should_sweep_partial_file(text, &meta, &mut is_live_game)
        };
        if should_delete {
            let _ = fs::remove_file(&path);
        }
    }
}

/// 安全清理 `%TEMP%` 或 `batch-jobs` 下超过 `max_age` 的历史孤儿 `yys-batch-*` 目录。
pub(crate) fn sweep_stale_batch_temp_dirs(temp_root: &Path, max_age: Duration) {
    let Ok(entries) = fs::read_dir(temp_root) else {
        return;
    };
    let now = SystemTime::now();
    for entry in entries.flatten() {
        let name = entry.file_name();
        let Some(uuid_part) = name.to_str().and_then(|t| t.strip_prefix("yys-batch-")) else {
            continue;
        };
        if !is_strict_uuid(uuid_part) {
            continue;
        }
        let path = entry.path();
        let is_old = fs::symlink_metadata(&path)
            .and_then(|m| m.modified())
            .ok()
            .and_then(|mtime| now.duration_since(mtime).ok())
            .is_some_and(|age| age >= max_age);
        if is_old {
            let _ = safe_remove_tree(&path, temp_root);
        }
    }
}

#[cfg(test)]
#[path = "reader_cleanup_tests.rs"]
mod tests;
