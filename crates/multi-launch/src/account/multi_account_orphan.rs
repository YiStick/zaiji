//! 孤儿 `multi-accounts/<uuid>` 目录只读诊断、确定性重挂与 NTFS 零穿透安全清理。

use crate::{
    launch::multi_instance_repair::InstanceRepairReport,
    multi_account_process::AccountProcess,
    multi_account_store as accounts,
    multi_launch::normalize_id,
    multi_process_claim::scan_claimable,
    runtime::MultiServices,
    storage::reparse_guard::{has_plain_file, is_forbidden_reparse},
};
use serde::Serialize;
use std::{collections::HashSet, fs, io::ErrorKind, path::Path, time::UNIX_EPOCH};

#[path = "multi_account_orphan_purge.rs"]
mod purge;
#[path = "multi_account_orphan_reattach.rs"]
mod reattach;
pub use purge::purge_orphan_account;
pub use reattach::reattach_orphan_account;

/// 单个未在 `accounts.json` 登记的残存账号目录只读诊断条目（严禁读取或暴露登录凭据内容）。
#[derive(Clone, Debug, Serialize)]
pub struct OrphanAccountProfile {
    pub account_id: String,
    pub has_profile_dir: bool,
    pub has_game_dir: bool,
    pub has_ready_marker: bool,
    pub has_login_cache_hint: bool,
    pub junction_count: usize,
    pub last_modified_ms: Option<u64>,
    pub running_process: Option<AccountProcess>,
}

/// 孤儿账号目录重挂完成后的诚实结果摘要。
#[derive(Clone, Debug, Serialize)]
pub struct ReattachResult {
    pub account_id: String,
    pub window_id: Option<String>,
    pub running_pid: Option<u32>,
    pub shell_repaired: Option<InstanceRepairReport>,
}

/// 仅扫描 `multi-accounts/` 直接子目录，返回合法小写 UUID 且不在 `registered` 集合中的孤儿目录名。
pub(crate) fn scan_orphan_ids(
    accounts_root: &Path,
    registered: &HashSet<String>,
) -> Result<Vec<String>, String> {
    let entries = match fs::read_dir(accounts_root) {
        Ok(entries) => entries,
        Err(error) if error.kind() == ErrorKind::NotFound => return Ok(Vec::new()),
        Err(error) => return Err(format!("无法遍历账号隔离目录：{error}")),
    };
    let mut ids = Vec::new();
    for entry in entries {
        let entry = entry.map_err(|error| error.to_string())?;
        let name = entry.file_name().to_string_lossy().into_owned();
        let Ok(norm_id) = normalize_id(&name) else {
            continue;
        };
        if registered.contains(&norm_id) {
            continue;
        }
        let path = entry.path();
        let meta = fs::symlink_metadata(&path).map_err(|error| error.to_string())?;
        if meta.is_dir() && !is_forbidden_reparse(&path, &meta) {
            ids.push(norm_id);
        }
    }
    ids.sort();
    ids.dedup();
    Ok(ids)
}

/// 只读检查账号隔离目录内是否存在非空网易登录缓存痕迹，绝不打开或解析文件内容。
fn detect_login_cache_hint(profile: &Path) -> bool {
    [
        profile.join("AppData/Roaming/Netease/Mpay"),
        profile.join("AppData/Local/Netease"),
    ]
    .iter()
    .any(|dir| {
        fs::read_dir(dir).ok().is_some_and(|entries| {
            entries.flatten().any(|entry| {
                entry
                    .metadata()
                    .ok()
                    .is_some_and(|m| m.is_file() && m.len() > 0)
            })
        })
    })
}

/// 统计已知层级内（`Desktop`、`game/*`、`game/Documents/*`）的 NTFS 联接/符号链接数量，绝不穿透跟随。
fn count_known_junctions(profile: &Path) -> usize {
    let is_link = |path: &Path| {
        fs::symlink_metadata(path)
            .ok()
            .is_some_and(|meta| is_forbidden_reparse(path, &meta))
    };
    let mut count = usize::from(is_link(&profile.join("Desktop")));
    for parent in [profile.join("game"), profile.join("game/Documents")] {
        if let Ok(entries) = fs::read_dir(&parent) {
            count += entries
                .flatten()
                .filter(|entry| is_link(&entry.path()))
                .count();
        }
    }
    count
}

/// 列出全部未在 `accounts.json` 登记的孤儿账号目录及其只读诊断与运行中进程占用。
pub fn list_orphan_accounts(services: &MultiServices) -> Result<Vec<OrphanAccountProfile>, String> {
    let accounts_root = accounts::root(&services.paths);
    let registered: HashSet<String> = {
        let _guard = services
            .account
            .0
            .lock()
            .map_err(|_| "账号档案暂不可用。")?;
        let _lock = accounts::lock(&accounts_root)?;
        accounts::load(&accounts_root)?
            .accounts
            .into_iter()
            .map(|record| record.id.to_ascii_lowercase())
            .collect()
    };
    let orphan_ids = scan_orphan_ids(&accounts_root, &registered)?;
    if orphan_ids.is_empty() {
        return Ok(Vec::new());
    }
    let claimed = scan_claimable(&services.paths, &[])
        .map(|r| r.claimed)
        .unwrap_or_default();
    let is_plain_dir = |path: &Path| {
        fs::symlink_metadata(path)
            .ok()
            .is_some_and(|meta| meta.is_dir() && !is_forbidden_reparse(path, &meta))
    };
    let mut profiles = Vec::with_capacity(orphan_ids.len());
    for account_id in orphan_ids {
        let dir = accounts_root.join(&account_id);
        let profile = dir.join("profile");
        let game = profile.join("game");
        let has_profile_dir = is_plain_dir(&profile);
        let has_game_dir = has_profile_dir && is_plain_dir(&game);
        let last_modified_ms = fs::symlink_metadata(&dir)
            .ok()
            .and_then(|meta| meta.modified().ok())
            .and_then(|time| time.duration_since(UNIX_EPOCH).ok())
            .and_then(|dur| u64::try_from(dur.as_millis()).ok());
        let running_process = claimed
            .iter()
            .find(|item| {
                item.account_id
                    .as_deref()
                    .is_some_and(|id| id.eq_ignore_ascii_case(&account_id))
            })
            .map(|item| item.process.clone());
        profiles.push(OrphanAccountProfile {
            account_id,
            has_profile_dir,
            has_game_dir,
            has_ready_marker: has_game_dir && has_plain_file(&game.join(".pinganchong-ready")),
            has_login_cache_hint: has_profile_dir && detect_login_cache_hint(&profile),
            junction_count: if has_profile_dir {
                count_known_junctions(&profile)
            } else {
                0
            },
            last_modified_ms,
            running_process,
        });
    }
    Ok(profiles)
}

#[cfg(test)]
#[path = "multi_account_orphan_tests.rs"]
mod tests;
