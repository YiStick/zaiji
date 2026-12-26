//! 增量更新同卷替换失败回滚与启动期陈旧暂存/备份清理辅助。

use std::{
    fs,
    path::{Path, PathBuf},
    thread,
    time::Duration,
};
use zaiji_multi_launch::storage::safe_remove::safe_remove_tree;

pub(crate) const STAGE_PREFIX: &str = ".update-stage-";
pub(crate) const BACKUP_PREFIX: &str = ".update-backup-";
const ROLLBACK_RETRY_COUNT: usize = 3;
const ROLLBACK_RETRY_DELAY: Duration = Duration::from_millis(80);

fn rename_with_retry(from: &Path, to: &Path) -> Result<(), std::io::Error> {
    let mut last_err = None;
    for attempt in 0..ROLLBACK_RETRY_COUNT {
        match fs::rename(from, to) {
            Ok(()) => return Ok(()),
            Err(err) => {
                last_err = Some(err);
                if attempt + 1 < ROLLBACK_RETRY_COUNT {
                    thread::sleep(ROLLBACK_RETRY_DELAY);
                }
            }
        }
    }
    Err(last_err.unwrap_or_else(|| std::io::Error::other("回滚重命名失败")))
}

fn remove_file_with_retry(target: &Path) {
    for attempt in 0..ROLLBACK_RETRY_COUNT {
        match fs::remove_file(target) {
            Ok(()) => return,
            Err(err) if err.kind() == std::io::ErrorKind::NotFound => return,
            Err(_) if attempt + 1 < ROLLBACK_RETRY_COUNT => thread::sleep(ROLLBACK_RETRY_DELAY),
            Err(_) => return,
        }
    }
}

/// 回滚已写入的新文件并恢复备份旧文件；若有任一旧文件未能回迁，严格保留 `backup_dir` 绝不误删。
pub(crate) fn rollback_failed_swap(
    install_dir: &Path,
    stage_dir: &Path,
    backup_dir: &Path,
    placed_new: &[PathBuf],
    backed_up: &[PathBuf],
) -> bool {
    for rel in placed_new.iter().rev() {
        remove_file_with_retry(&install_dir.join(rel));
    }
    let mut all_restored = true;
    for rel in backed_up.iter().rev() {
        let bak = backup_dir.join(rel);
        let live = install_dir.join(rel);
        if rename_with_retry(&bak, &live).is_err() && !live.exists() {
            all_restored = false;
        }
    }
    let _ = safe_remove_tree(stage_dir, install_dir);
    if all_restored {
        let _ = safe_remove_tree(backup_dir, install_dir);
    }
    all_restored
}

/// 启动期安全清理上次增量更新遗留的 `.update-backup-*` 与 `.update-stage-*` 目录（绝不穿透联接）。
pub(crate) fn cleanup_stale_backups(install_dir: &Path) {
    let Ok(entries) = fs::read_dir(install_dir) else {
        return;
    };
    for entry in entries.flatten() {
        let name = entry.file_name();
        let Some(text) = name.to_str() else { continue };
        if text.starts_with(BACKUP_PREFIX) || text.starts_with(STAGE_PREFIX) {
            let _ = safe_remove_tree(&entry.path(), install_dir);
        }
    }
}

/// 启动期安全清理上次整包/增量更新遗留的 `updater-staging/job-*` 临时目录，避免磁盘残留大文件。
pub(crate) fn cleanup_stale_staging(local_data_dir: &Path) {
    let staging = local_data_dir.join("updater-staging");
    let Ok(entries) = fs::read_dir(&staging) else {
        return;
    };
    for entry in entries.flatten() {
        let name = entry.file_name();
        if name.to_str().is_some_and(|text| text.starts_with("job-")) {
            let _ = safe_remove_tree(&entry.path(), &staging);
        }
    }
}
