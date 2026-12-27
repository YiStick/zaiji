//! 跨目录纯 JSON 配置影子快照仓库：滚动保留 5 份带 SHA-256 校验的快照，零联接、零凭据。

use crate::{
    multi_account_environment::private_directory_labeled,
    runtime::StoragePaths,
    storage::{json_store::rename_atomic_retry, safe_remove::safe_remove_tree, sha256::sha256_hex},
};
use serde::{Deserialize, Serialize};
use std::{
    collections::BTreeMap,
    path::Path,
    sync::atomic::{AtomicU64, Ordering},
    time::{SystemTime, UNIX_EPOCH},
};

#[path = "config_snapshot_io.rs"]
mod io;
pub(crate) use io::{list_snapshot_dirs, snapshots_dir};
use io::{lock_snapshots, read_ordinary_bounded, write_synced};

static SNAP_SEQ: AtomicU64 = AtomicU64::new(0);

/// 最多滚动保留的影子快照份数。
pub const SNAPSHOT_KEEP_COUNT: usize = 5;
/// 单个配置快照文件体积上限（1 MiB），防止异常大文件或缓存进入备份。
pub(super) const MAX_SNAPSHOT_FILE_BYTES: u64 = 1_048_576;
/// 托管进程记录快照槽位名。
pub const SLOT_PROCESSES: &str = "processes.json";
/// 账号档案记录快照槽位名。
pub const SLOT_ACCOUNTS: &str = "accounts.json";
/// 桌面客户端多开界面设置快照槽位名。
pub const SLOT_SETTINGS: &str = "multi-launch.json";
/// 允许进入影子快照的白名单槽位集合，严格排除任何游戏登录缓存。
const ALLOWED_SLOTS: [&str; 3] = [SLOT_PROCESSES, SLOT_ACCOUNTS, SLOT_SETTINGS];

#[derive(Clone, Debug, Serialize, Deserialize)]
struct SnapshotManifest {
    version: u32,
    created_at_ms: u64,
    files: BTreeMap<String, String>,
}

/// 已通过 SHA-256 完整性校验的影子快照数据包。
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct SnapshotBundle {
    pub created_at_ms: u64,
    pub files: BTreeMap<String, Vec<u8>>,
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
    let _snap_lock = lock_snapshots(backup_dir)?;
    let root = snapshots_dir(backup_dir);
    private_directory_labeled(&root, "配置快照目录")?;
    if load_latest_valid_snapshot(backup_dir)?.is_some_and(|latest| latest.files == *files) {
        return Ok(false);
    }
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|e| e.to_string())?;
    let seq = SNAP_SEQ.fetch_add(1, Ordering::Relaxed);
    let final_name = format!("snap-{:020}-{seq:06}", now.as_nanos());
    let staging = root.join(format!("{final_name}.{}.next", std::process::id()));
    private_directory_labeled(&staging, "配置快照目录")?;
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
        rename_atomic_retry(&staging, &root.join(final_name))
            .map_err(|e| format!("无法提交影子快照：{e}"))
    })();
    if let Err(err) = write_result {
        let _ = safe_remove_tree(&staging, &root);
        return Err(err);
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
use std::{fs, path::PathBuf};

#[cfg(test)]
#[path = "config_snapshot_tests.rs"]
mod tests;
