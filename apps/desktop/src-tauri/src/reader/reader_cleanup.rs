// 读取结果目录防联接初始化、UUID 严格校验与启动期陈旧结果/批量临时目录扫除。
use crate::{
    launcher_exec::CREATE_NO_WINDOW_FLAG,
    protocol_utils::{is_forbidden_ancestor_reparse, is_symlink_or_reparse},
};
use std::{
    fs,
    os::windows::process::CommandExt,
    path::{Path, PathBuf},
    process::{Child, Command, Stdio},
    time::{Duration, SystemTime},
};
use zaiji_multi_launch::storage::safe_remove::safe_remove_tree;

/// 以无窗口继承令牌参数拉起批量模式 `zaiji-live-launcher.exe` 子进程。
pub(crate) fn spawn_batch_launcher(
    launcher: &Path,
    agent: &Path,
    dir: &Path,
    targets_file: &Path,
    root: &Path,
) -> Result<Child, String> {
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

const STALE_BATCH_TEMP_MAX_AGE: Duration = Duration::from_secs(600);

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
    if raw.len() != 36 {
        return false;
    }
    raw.bytes().enumerate().all(|(idx, b)| match idx {
        8 | 13 | 18 | 23 => b == b'-',
        _ => b.is_ascii_hexdigit(),
    })
}

fn extract_artifact_pid(file_name: &str) -> Option<u32> {
    for (prefix, suffix) in [
        ("result-", ".json"),
        ("launch-", ".txt"),
        ("scopes-", ".json"),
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

/// 校验并创建无受禁重解析点的读取结果目录，随后清理已退出进程的残留结果碎片与陈旧 `%TEMP%\yys-batch-*`。
pub(crate) fn prepare_and_sweep_reader_dirs(results_root: &Path) -> Result<(), String> {
    for ancestor in results_root.ancestors() {
        if ancestor
            .to_string_lossy()
            .trim_end_matches(['\\', '/'])
            .len()
            <= 3
        {
            break;
        }
        if let Ok(meta) = fs::symlink_metadata(ancestor)
            && (is_forbidden_ancestor_reparse(ancestor, &meta) || !meta.is_dir())
        {
            return Err("读取结果目录祖先路径包含受禁重解析点或非目录。".into());
        }
    }
    fs::create_dir_all(results_root).map_err(|e| format!("无法准备读取目录：{e}"))?;
    let meta = fs::symlink_metadata(results_root).map_err(|e| format!("无法校验读取目录：{e}"))?;
    if !meta.is_dir() || is_symlink_or_reparse(&meta) {
        return Err("读取结果目录不能为符号链接或重解析点。".into());
    }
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

/// 清理 `reader-results/` 下所有对应 PID 已不再是存活游戏进程的陈旧临时文件。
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
        let Some(pid) = extract_artifact_pid(text) else {
            continue;
        };
        if !is_live_game(pid)
            && let Ok(meta) = fs::symlink_metadata(entry.path())
            && meta.is_file()
            && !is_symlink_or_reparse(&meta)
        {
            let _ = fs::remove_file(entry.path());
        }
    }
}

/// 安全清理 `%TEMP%` 下超过 `max_age` 的历史孤儿 `yys-batch-*` 目录。
pub(crate) fn sweep_stale_batch_temp_dirs(temp_root: &Path, max_age: Duration) {
    let Ok(entries) = fs::read_dir(temp_root) else {
        return;
    };
    let now = SystemTime::now();
    for entry in entries.flatten() {
        let name = entry.file_name();
        let Some(text) = name.to_str() else { continue };
        let Some(uuid_part) = text.strip_prefix("yys-batch-") else {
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
