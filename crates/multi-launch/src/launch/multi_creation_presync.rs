//! 批量拉起首个游戏进程前的共享资源联接预同步：覆盖常规实例与绑定账号目录。

use crate::{
    multi_creation_protocol::CreationInput, multi_launch::normalize_id,
    multi_process_claim::scan_claimable, multi_process_store as processes, runtime::MultiServices,
    storage::reparse_guard::is_forbidden_reparse,
};
use std::{
    collections::HashSet,
    fs,
    io::ErrorKind,
    path::Path,
    sync::atomic::{AtomicBool, Ordering},
};

/// 核验路径为已存在且非受禁重解析点（兼容 OneDrive 云同步目录，阻断符号链接与 NTFS 联接）的纯实体目录。
fn is_plain_dir(path: &Path) -> bool {
    fs::symlink_metadata(path).is_ok_and(|meta| meta.is_dir() && !is_forbidden_reparse(path, &meta))
}

/// 核验实例就绪标记为真实普通文件（拒绝目录或符号链接/重解析点伪造）。
fn has_plain_ready_marker(instance: &Path) -> bool {
    let marker = instance.join(".pinganchong-ready");
    fs::symlink_metadata(&marker)
        .is_ok_and(|meta| meta.is_file() && !is_forbidden_reparse(&marker, &meta))
}

/// 在拉起首个进程前，统一为本批未运行的已有实例（含绑定账号目录）预同步共享资源联接。
/// 单项异常不在此中断，交由后续顺序创建按准确 slot 归属并汇报错误。
pub(crate) fn presync_batch_resources(
    input: &CreationInput,
    services: &MultiServices,
    cancelled: &AtomicBool,
) {
    if services.launch.ensure_recovered().is_err() {
        return;
    }
    let Ok(game_root) = crate::multi_launch::check_root(Path::new(&input.root)) else {
        return;
    };
    let Ok(_starting) = services.launch.1.lock() else {
        return;
    };
    let accounts_root = crate::multi_account_store::root(&services.paths);
    let Some((running_windows, running_accounts)) =
        collect_running_sets_for_presync(services, &accounts_root, &game_root)
    else {
        return;
    };
    for entry in &input.entries {
        if cancelled.load(Ordering::Acquire) {
            break;
        }
        let Ok(wid) = normalize_id(&entry.id) else {
            continue;
        };
        if running_windows.contains(&wid)
            || matches!(
                crate::multi_launch::instance_status(wid.clone(), &services.launch),
                Ok(status) if status.running
            )
        {
            continue;
        }
        let instance = match &entry.account_id {
            Some(raw_account_id) => {
                let Ok(account_id) = normalize_id(raw_account_id) else {
                    continue;
                };
                if running_accounts.contains(&account_id) {
                    continue;
                }
                adopt_idle_legacy_account(services, &accounts_root, &account_id);
                let acct_dir = accounts_root.join(&account_id);
                let profile_dir = acct_dir.join("profile");
                let game_dir = profile_dir.join("game");
                if !is_plain_dir(&accounts_root)
                    || !is_plain_dir(&acct_dir)
                    || !is_plain_dir(&profile_dir)
                    || !is_plain_dir(&game_dir)
                {
                    continue;
                }
                game_dir
            }
            None => {
                let instances_root = game_root.join(".pinganchong-instances");
                let inst_dir = instances_root.join(&wid);
                if !is_plain_dir(&instances_root) || !is_plain_dir(&inst_dir) {
                    continue;
                }
                inst_dir
            }
        };
        if has_plain_ready_marker(&instance) {
            let _ = crate::multi_instance::sync_existing_resources(&game_root, &instance);
        }
    }
}

/// 综合持久化进程账本、账号档案与实时 PEB 扫描收集运行中窗口与账号 ID（全部归一化为小写）。
/// 若账本读取失败或存在无法核实的高权限/启动中游戏进程，返回 `None` 保守跳过整批预同步。
fn collect_running_sets_for_presync(
    services: &MultiServices,
    accounts_root: &Path,
    game_root: &Path,
) -> Option<(HashSet<String>, HashSet<String>)> {
    let mut running_windows = HashSet::new();
    let mut running_accounts = HashSet::new();
    {
        let proc_root = processes::root(&services.paths);
        match fs::symlink_metadata(&proc_root) {
            Ok(_) => {
                let _proc_lock = processes::lock(&proc_root).ok()?;
                let proc_file = processes::load(&proc_root).ok()?;
                for wid in processes::live(proc_file.processes).ok()?.into_keys() {
                    running_windows.insert(wid.to_ascii_lowercase());
                }
            }
            Err(err) if err.kind() == ErrorKind::NotFound => {}
            Err(_) => return None,
        }
    }
    {
        let _guard = services.account.0.lock().ok()?;
        match fs::symlink_metadata(accounts_root) {
            Ok(_) => {
                let _file_lock = crate::multi_account_store::lock(accounts_root).ok()?;
                let file = crate::multi_account_store::load(accounts_root).ok()?;
                for account in &file.accounts {
                    let is_live = crate::multi_account_store::view(account)
                        .map(|view| view.running)
                        .unwrap_or(true);
                    if is_live {
                        running_accounts.insert(account.id.to_ascii_lowercase());
                        if let Some(active) = &account.active {
                            running_windows.insert(active.window_id.to_ascii_lowercase());
                        }
                    }
                }
            }
            Err(err) if err.kind() == ErrorKind::NotFound => {}
            Err(_) => return None,
        }
    }
    let scan = scan_claimable(&services.paths, &[game_root.to_path_buf()]).ok()?;
    if !scan.access_denied_pids.is_empty() || !scan.unverified_pids.is_empty() {
        return None;
    }
    for acct_id in scan.conflicted_account_ids {
        running_accounts.insert(acct_id.to_ascii_lowercase());
    }
    for wid in scan.conflicted_window_ids {
        running_windows.insert(wid.to_ascii_lowercase());
    }
    for item in scan.claimed {
        if !item.process.window_id.is_empty() {
            running_windows.insert(item.process.window_id.to_ascii_lowercase());
        }
        if let Some(acct_id) = item.account_id {
            running_accounts.insert(acct_id.to_ascii_lowercase());
        }
    }
    Some((running_windows, running_accounts))
}

/// 若未运行账号仍残留在旧标识目录，则在账号互斥锁与文件锁保护下按需先行迁入，以便随后执行共享资源预同步。
fn adopt_idle_legacy_account(services: &MultiServices, accounts_root: &Path, account_id: &str) {
    let Some(legacy_dir) =
        crate::multi_account_environment::legacy_account_dir(accounts_root, account_id)
    else {
        return;
    };
    if std::fs::symlink_metadata(&legacy_dir).is_err() {
        return;
    }
    let Ok(_guard) = services.account.0.lock() else {
        return;
    };
    let Ok(_file_lock) = crate::multi_account_store::lock(accounts_root) else {
        return;
    };
    let _ = crate::multi_account_environment::adopt_legacy_account_dir(accounts_root, account_id);
}

#[cfg(test)]
#[path = "multi_creation_presync_tests.rs"]
mod tests;

#[cfg(test)]
#[path = "multi_creation_presync_guard_tests.rs"]
mod guard_tests;
