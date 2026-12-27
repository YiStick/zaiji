//! 影子快照底层受限文件读写、目录枚举与专用互斥文件锁。

use super::MAX_SNAPSHOT_FILE_BYTES;
use crate::{
    multi_account_environment::private_directory_labeled,
    storage::reparse_guard::is_forbidden_reparse,
};
use std::{
    fs,
    io::{ErrorKind, Write},
    path::{Path, PathBuf},
    thread,
    time::Duration,
};

/// 校验文件为非禁止重解析点且不超过体积上限的普通文件后读取字节（含共享冲突短退避重试）。
pub(super) fn read_ordinary_bounded(path: &Path) -> Result<Option<Vec<u8>>, String> {
    let meta = match fs::symlink_metadata(path) {
        Ok(meta) => meta,
        Err(error) if error.kind() == ErrorKind::NotFound => return Ok(None),
        Err(error) => return Err(format!("无法检查快照文件 {}：{error}", path.display())),
    };
    if !meta.is_file() || is_forbidden_reparse(path, &meta) || meta.len() > MAX_SNAPSHOT_FILE_BYTES
    {
        return Err(format!("快照文件属性或体积异常：{}", path.display()));
    }
    for attempt in 0..3 {
        match fs::read(path) {
            Ok(bytes) => return Ok(Some(bytes)),
            Err(err)
                if attempt < 2
                    && (err.kind() == ErrorKind::PermissionDenied
                        || matches!(err.raw_os_error(), Some(5 | 32 | 33))) =>
            {
                thread::sleep(Duration::from_millis(15));
            }
            Err(error) => return Err(format!("无法读取快照文件 {}：{error}", path.display())),
        }
    }
    Err(format!("读取快照文件超时：{}", path.display()))
}

/// 返回快照根目录下的 `snapshots` 子目录路径。
pub(crate) fn snapshots_dir(backup_dir: &Path) -> PathBuf {
    backup_dir.join("snapshots")
}

/// 按目录名倒序列出全部已提交的 `snap-*` 快照目录（最新在前）。
pub(crate) fn list_snapshot_dirs(root: &Path) -> Result<Vec<PathBuf>, String> {
    let entries = match fs::read_dir(root) {
        Ok(entries) => entries,
        Err(error) if error.kind() == ErrorKind::NotFound => return Ok(Vec::new()),
        Err(error) => return Err(format!("无法遍历影子快照目录：{error}")),
    };
    let mut dirs = Vec::new();
    for entry in entries {
        let entry = entry.map_err(|error| format!("读取快照条目失败：{error}"))?;
        let name = entry.file_name().to_string_lossy().into_owned();
        if !name.starts_with("snap-") || name.ends_with(".next") {
            continue;
        }
        let path = entry.path();
        let meta = fs::symlink_metadata(&path).map_err(|error| error.to_string())?;
        if meta.is_dir() && !is_forbidden_reparse(&path, &meta) {
            dirs.push(path);
        }
    }
    dirs.sort_by(|left, right| right.file_name().cmp(&left.file_name()));
    Ok(dirs)
}

/// 将字节写入普通文件并执行 `sync_all` 刷盘。
pub(super) fn write_synced(path: &Path, bytes: &[u8]) -> Result<(), String> {
    let mut file = fs::File::create(path)
        .map_err(|error| format!("无法写入快照文件 {}：{error}", path.display()))?;
    file.write_all(bytes)
        .and_then(|_| file.sync_all())
        .map_err(|error| format!("无法刷盘快照文件 {}：{error}", path.display()))
}

/// 获取影子快照目录专用互斥文件锁，串行化并发快照提交与旧快照轮转淘汰。
pub(super) fn lock_snapshots(backup_dir: &Path) -> Result<fs::File, String> {
    private_directory_labeled(backup_dir, "配置快照目录")?;
    let file = fs::OpenOptions::new()
        .create(true)
        .truncate(false)
        .read(true)
        .write(true)
        .open(backup_dir.join("snapshots.lock"))
        .map_err(|e| format!("无法打开影子快照锁：{e}"))?;
    for attempt in 0..20 {
        match file.try_lock() {
            Ok(()) => return Ok(file),
            Err(_) if attempt < 19 => thread::sleep(Duration::from_millis(20)),
            Err(e) => return Err(format!("影子快照正忙，请稍后重试：{e}")),
        }
    }
    Err("影子快照锁获取超时。".into())
}
