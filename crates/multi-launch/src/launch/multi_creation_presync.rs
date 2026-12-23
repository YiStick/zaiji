//! 批量拉起首个游戏进程前的共享资源联接预同步：覆盖常规实例与绑定账号目录。

use crate::{multi_creation_protocol::CreationInput, runtime::MultiServices};
use std::{
    collections::HashSet,
    path::Path,
    sync::atomic::{AtomicBool, Ordering},
};

/// 在拉起首个进程前，统一为本批未运行的已有实例（含绑定账号目录）预同步共享资源联接。
/// 单项异常不在此中断，交由后续顺序创建按准确 slot 归属并汇报错误。
pub(crate) fn presync_batch_resources(
    input: &CreationInput,
    services: &MultiServices,
    cancelled: &AtomicBool,
) {
    let Ok(game_root) = crate::multi_launch::check_root(Path::new(&input.root)) else {
        return;
    };
    let Ok(_starting) = services.launch.1.lock() else {
        return;
    };
    let accounts_root = crate::multi_account_store::root(&services.paths);
    let running_accounts = collect_running_accounts(services, &accounts_root);
    for entry in &input.entries {
        if cancelled.load(Ordering::Acquire) {
            break;
        }
        if matches!(
            crate::multi_launch::instance_status(entry.id.clone(), &services.launch),
            Ok(status) if status.running
        ) {
            continue;
        }
        let instance = match &entry.account_id {
            Some(account_id) => {
                let Some(active) = &running_accounts else {
                    continue;
                };
                if active.contains(account_id)
                    || crate::multi_launch::validate_id(account_id).is_err()
                {
                    continue;
                }
                adopt_idle_legacy_account(services, &accounts_root, account_id);
                accounts_root.join(account_id).join("profile").join("game")
            }
            None => game_root.join(".pinganchong-instances").join(&entry.id),
        };
        if instance.is_dir() && instance.join(".pinganchong-ready").is_file() {
            let _ = crate::multi_instance::sync_existing_resources(&game_root, &instance);
        }
    }
}

/// 读取当前处于运行占用的账号 ID 集合；账本读取失败时返回 `None` 保守跳过账号目录预同步。
fn collect_running_accounts(
    services: &MultiServices,
    accounts_root: &Path,
) -> Option<HashSet<String>> {
    let _guard = services.account.0.lock().ok()?;
    let _file_lock = crate::multi_account_store::lock(accounts_root).ok()?;
    let file = crate::multi_account_store::load(accounts_root).ok()?;
    let running = file
        .accounts
        .iter()
        .filter(|account| {
            crate::multi_account_store::view(account)
                .map(|view| view.running)
                .unwrap_or(true)
        })
        .map(|account| account.id.clone())
        .collect();
    Some(running)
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
