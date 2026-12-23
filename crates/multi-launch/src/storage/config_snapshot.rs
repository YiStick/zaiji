//! 跨目录纯 JSON 配置影子快照仓库：滚动保留 5 份带 SHA-256 校验的快照，零联接、零凭据。

use crate::{
    multi_account_environment::private_directory,
    runtime::StoragePaths,
    storage::{safe_remove::safe_remove_tree, sha256::sha256_hex},
};
use serde::{Deserialize, Serialize};
use std::{
    collections::BTreeMap,
    fs,
    io::{ErrorKind, Write},
    os::windows::fs::MetadataExt,
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};

/// 最多滚动保留的影子快照份数。
pub const SNAPSHOT_KEEP_COUNT: usize = 5;
/// 单个配置快照文件体积上限（1 MiB），防止异常大文件或缓存进入备份。
const MAX_SNAPSHOT_FILE_BYTES: u64 = 1_048_576;
/// 托管进程记录快照槽位名。
pub const SLOT_PROCESSES: &str = "processes.json";
/// 账号档案记录快照槽位名。
pub const SLOT_ACCOUNTS: &str = "accounts.json";
/// 桌面客户端多开界面设置快照槽位名。
pub const SLOT_SETTINGS: &str = "multi-launch.json";
/// 允许进入影子快照的白名单槽位集合，严格排除任何游戏登录缓存。
const ALLOWED_SLOTS: [&str; 3] = [SLOT_PROCESSES, SLOT_ACCOUNTS, SLOT_SETTINGS];

/// 影子快照清单，记录版本、时间戳与各槽位 SHA-256 校验摘要。
#[derive(Clone, Debug, Serialize, Deserialize)]
struct SnapshotManifest {
    version: u32,
    created_at_ms: u64,
    files: BTreeMap<String, String>,
}

/// 已通过 SHA-256 完整性校验的影子快照数据包。
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct SnapshotBundle {
    /// 快照生成时的 Unix 毫秒时间戳。
    pub created_at_ms: u64,
    /// 各槽位对应的原始 UTF-8 JSON 字节内容。
    pub files: BTreeMap<String, Vec<u8>>,
}

/// 校验文件为非重解析点且不超过上限的普通文件后读取字节。
fn read_ordinary_bounded(path: &Path) -> Result<Option<Vec<u8>>, String> {
    let meta = match fs::symlink_metadata(path) {
        Ok(meta) => meta,
        Err(error) if error.kind() == ErrorKind::NotFound => return Ok(None),
        Err(error) => return Err(format!("无法检查快照文件 {}：{error}", path.display())),
    };
    if !meta.is_file()
        || (meta.file_attributes() & 0x400) != 0
        || meta.len() > MAX_SNAPSHOT_FILE_BYTES
    {
        return Err(format!("快照文件属性或体积异常：{}", path.display()));
    }
    fs::read(path)
        .map(Some)
        .map_err(|error| format!("无法读取快照文件 {}：{error}", path.display()))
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
        if meta.is_dir() && (meta.file_attributes() & 0x400) == 0 {
            dirs.push(path);
        }
    }
    dirs.sort_by(|left, right| right.file_name().cmp(&left.file_name()));
    Ok(dirs)
}

/// 读取并校验单个快照目录；校验失败返回 `None` 供上层自动回退更早份。
fn read_verified_snapshot(dir: &Path) -> Option<SnapshotBundle> {
    let manifest_bytes = read_ordinary_bounded(&dir.join("manifest.json")).ok()??;
    let manifest: SnapshotManifest = serde_json::from_slice(&manifest_bytes).ok()?;
    if manifest.version != 1 || manifest.files.is_empty() || manifest.files.len() > 3 {
        return None;
    }
    let mut files = BTreeMap::new();
    for (slot, expected_hash) in &manifest.files {
        let bytes = ALLOWED_SLOTS
            .contains(&slot.as_str())
            .then(|| read_ordinary_bounded(&dir.join(slot)).ok()?)
            .flatten()?;
        if sha256_hex(&bytes) != *expected_hash {
            return None;
        }
        files.insert(slot.clone(), bytes);
    }
    Some(SnapshotBundle {
        created_at_ms: manifest.created_at_ms,
        files,
    })
}

/// 将字节写入普通文件并执行 `sync_all` 刷盘。
fn write_synced(path: &Path, bytes: &[u8]) -> Result<(), String> {
    let mut file = fs::File::create(path)
        .map_err(|error| format!("无法写入快照文件 {}：{error}", path.display()))?;
    file.write_all(bytes)
        .and_then(|_| file.sync_all())
        .map_err(|error| format!("无法刷盘快照文件 {}：{error}", path.display()))
}

/// 将白名单槽位字节集合原子保存为一份新快照，内容与最新有效快照完全相同时跳过冗余写盘。
pub fn save_snapshot(backup_dir: &Path, files: &BTreeMap<String, Vec<u8>>) -> Result<bool, String> {
    if files.is_empty() {
        return Ok(false);
    }
    let mut hashes = BTreeMap::new();
    for (slot, bytes) in files {
        if !ALLOWED_SLOTS.contains(&slot.as_str()) || bytes.len() as u64 > MAX_SNAPSHOT_FILE_BYTES {
            return Err(format!("影子快照槽位 {slot} 非法或超出体积上限。"));
        }
        hashes.insert(slot.clone(), sha256_hex(bytes));
    }
    private_directory(backup_dir)?;
    let root = snapshots_dir(backup_dir);
    private_directory(&root)?;
    if load_latest_valid_snapshot(backup_dir)?.is_some_and(|latest| latest.files == *files) {
        return Ok(false);
    }
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|e| e.to_string())?;
    let stamp = now.as_nanos();
    let staging = root.join(format!("snap-{stamp:020}.next"));
    private_directory(&staging)?;
    let write_result = (|| -> Result<(), String> {
        for (slot, bytes) in files {
            write_synced(&staging.join(slot), bytes)?;
        }
        let manifest = SnapshotManifest {
            version: 1,
            created_at_ms: u64::try_from(now.as_millis()).unwrap_or(u64::MAX),
            files: hashes,
        };
        let bytes = serde_json::to_vec_pretty(&manifest).map_err(|e| e.to_string())?;
        write_synced(&staging.join("manifest.json"), &bytes)?;
        fs::rename(&staging, root.join(format!("snap-{stamp:020}")))
            .map_err(|e| format!("无法提交影子快照：{e}"))
    })();
    if write_result.is_err() {
        let _ = safe_remove_tree(&staging, &root);
        return write_result.map(|()| false);
    }
    for old_dir in list_snapshot_dirs(&root)?
        .into_iter()
        .skip(SNAPSHOT_KEEP_COUNT)
    {
        let _ = safe_remove_tree(&old_dir, &root);
    }
    Ok(true)
}

/// 从最新到最旧查找首份通过 SHA-256 校验的有效影子快照。
pub fn load_latest_valid_snapshot(backup_dir: &Path) -> Result<Option<SnapshotBundle>, String> {
    for dir in list_snapshot_dirs(&snapshots_dir(backup_dir))? {
        if let Some(bundle) = read_verified_snapshot(&dir) {
            return Ok(Some(bundle));
        }
    }
    Ok(None)
}

/// 从当前存储路径采集现有三份配置并保存为影子快照（均缺失时不写入空快照）。
pub fn capture_from_storage(paths: &StoragePaths) -> Result<bool, String> {
    let Some(backup_dir) = paths.backup_dir() else {
        return Ok(false);
    };
    let sources = [
        (SLOT_PROCESSES, paths.windows_dir().join("processes.json")),
        (SLOT_ACCOUNTS, paths.accounts_dir().join("accounts.json")),
        (
            SLOT_SETTINGS,
            paths.settings_dir().join("multi-launch.json"),
        ),
    ];
    let mut files = BTreeMap::new();
    for (slot, path) in sources {
        if let Some(bytes) = read_ordinary_bounded(&path)?
            && serde_json::from_slice::<serde_json::Value>(&bytes).is_ok()
        {
            files.insert(slot.to_owned(), bytes);
        }
    }
    save_snapshot(backup_dir, &files)
}

#[cfg(test)]
#[path = "config_snapshot_tests.rs"]
mod tests;
