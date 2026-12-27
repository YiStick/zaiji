//! 冷启动影子快照还原与按需 PEB Level 1/2 确定性进程自动接管辅助。

use super::RecoverySummary;
use crate::multi_account_process::AccountProcess;
use crate::multi_managed_process::ManagedProcess;
use crate::multi_process_claim::{ClaimConfidence, scan_claimable};
use crate::multi_process_marker::LaunchMode;
use crate::storage::config_snapshot::{self, SLOT_ACCOUNTS, SLOT_PROCESSES, SLOT_SETTINGS};
use crate::storage::json_store::write_atomic_synced;
use crate::{multi_account_store as accounts, multi_launch::normalize_id};
use crate::{multi_process_store as store, runtime::MultiServices};
use std::collections::HashMap;

/// 在账号锁内核验候选进程是否可按常规/账号窗口接管（阻断在途监听、未核实绑定会话与未登记的绑定孤儿进程）。
#[rustfmt::skip]
pub(super) fn can_claim_as_managed_window(
    account_file: &accounts::AccountFile, account_id: Option<&str>,
    mode: LaunchMode, services: &MultiServices, window_id: &str,
) -> bool {
    let Some(acct_id) = account_id else { return mode != LaunchMode::Binding; };
    if services.binding_watch.is_watching(acct_id, window_id)
        || services.binding_watch.is_watching_account(acct_id)
    {
        return false;
    }
    let rec = account_file.accounts.iter().find(|r| r.id.eq_ignore_ascii_case(acct_id));
    if rec.is_some_and(|r| {
        !r.binding_verified && r.binding_window_id.as_deref().is_some_and(|b| b.eq_ignore_ascii_case(window_id))
    }) {
        return false;
    }
    if mode != LaunchMode::Binding { return true; }
    rec.is_some_and(|r| {
        let other = r.binding_window_id.as_deref().is_none_or(|b| !b.eq_ignore_ascii_case(window_id));
        r.binding_verified || r.binding_window_id.is_none() || (r.role.is_some() && other)
    })
}

/// 清理其他账号档案中指向同一 `window_id` 或 `pid` 的陈旧 `active` 占用，返回是否发生变更。
pub(crate) fn purge_cross_account_stale_active(
    account_file: &mut accounts::AccountFile,
    keep_account_id: Option<&str>,
    window_id: &str,
    pid: u32,
) -> bool {
    let mut changed = false;
    for rec in &mut account_file.accounts {
        let keep = keep_account_id.is_some_and(|k| rec.id.eq_ignore_ascii_case(k));
        if !keep
            && rec
                .active
                .as_ref()
                .is_some_and(|a| a.pid == pid || a.window_id.eq_ignore_ascii_case(window_id))
        {
            rec.active = None;
            changed = true;
        }
    }
    changed
}

/// 将已核实存活的进程表写入内存 `LaunchState`（同进程保留活跃 `Child` 句柄），释放锁后再恢复原生窗口边框。
pub(crate) fn attach_verified_processes(
    services: &MultiServices,
    verified: HashMap<String, AccountProcess>,
) -> Result<(), String> {
    let mut identities = Vec::with_capacity(verified.len());
    {
        let mut processes = services.launch.0.lock().map_err(|_| "启动状态不可用。")?;
        for (id, identity) in verified {
            identities.push(identity.clone());
            let child = processes.remove(&id).and_then(|mut prev| {
                if (prev.identity.pid, prev.identity.created) == (identity.pid, identity.created) {
                    prev.child.take()
                } else {
                    if let Some(mut stale) = prev.child.take() {
                        let _ = stale.try_wait();
                    }
                    None
                }
            });
            let recovered = child.is_none();
            #[rustfmt::skip]
            processes.insert(id, ManagedProcess { child, identity, recovered });
        }
    }
    for identity in &identities {
        if let Some(hwnd) = crate::multi_window::find_main_window(identity.pid)
            && crate::multi_window::verify_window_belongs_to(hwnd, identity).unwrap_or(false)
            && let Err(error) = crate::multi_window_frame::prepare(hwnd)
        {
            crate::logging::warn("multi", &format!("恢复游戏窗口边框失败：{error}"));
        }
    }
    Ok(())
}

/// 当主文件与 `.previous.json` 均缺失时，尝试从跨目录影子快照原子还原缺失的 JSON 槽位。
pub(super) fn try_restore_from_snapshot(
    services: &MultiServices,
    summary: &mut RecoverySummary,
) -> Result<(), String> {
    let Some(backup_dir) = services.paths.backup_dir() else {
        return Ok(());
    };
    let Some(bundle) = config_snapshot::load_latest_valid_snapshot(backup_dir)? else {
        return Ok(());
    };
    let p = &services.paths;
    let targets = [
        (SLOT_PROCESSES, p.windows_dir().join("processes.json")),
        (SLOT_ACCOUNTS, p.accounts_dir().join("accounts.json")),
        (SLOT_SETTINGS, p.settings_dir().join("multi-launch.json")),
    ];
    for (slot, path) in targets {
        let Some(bytes) = (!path.exists()).then(|| bundle.files.get(slot)).flatten() else {
            continue;
        };
        if (slot == SLOT_PROCESSES && store::parse_bytes(bytes).is_err())
            || (slot == SLOT_ACCOUNTS && accounts::parse_bytes(bytes).is_err())
        {
            continue;
        }
        if let Some(parent) = path.parent() {
            crate::multi_account_environment::private_directory(parent)?;
        }
        write_atomic_synced(&path, bytes, slot)
            .map_err(|error| format!("无法从快照还原 {slot}：{error}"))?;
        summary.restored_from_snapshot = true;
    }
    Ok(())
}

/// 执行按需 PEB 确定性认领：自动接管 Level 1 常规/账号/已转正绑定进程，拦截未完成绑定会话。
pub(super) fn adopt_deterministic_processes(
    services: &MultiServices,
    verified: &mut HashMap<String, AccountProcess>,
    account_file: &mut accounts::AccountFile,
    summary: &mut RecoverySummary,
) -> Result<(), String> {
    let scan = scan_claimable(&services.paths, &[])?;
    summary.access_denied_pids = scan.access_denied_pids;
    summary.conflicts = scan.conflicts;
    for mut item in scan.claimed {
        if !can_claim_as_managed_window(
            account_file,
            item.account_id.as_deref(),
            item.mode,
            services,
            &item.process.window_id,
        ) {
            continue;
        }
        match item.confidence {
            ClaimConfidence::FullDeterministic => {
                let Ok(norm_wid) = normalize_id(&item.process.window_id) else {
                    continue;
                };
                if verified.len() >= 100
                    || verified.contains_key(&norm_wid)
                    || verified.values().any(|other| other.pid == item.process.pid)
                {
                    continue;
                }
                item.process.window_id = norm_wid.clone();
                purge_cross_account_stale_active(
                    account_file,
                    item.account_id.as_deref(),
                    &norm_wid,
                    item.process.pid,
                );
                if let Some(account_id) = &item.account_id
                    && let Some(rec) = account_file
                        .accounts
                        .iter_mut()
                        .find(|r| r.id.eq_ignore_ascii_case(account_id))
                {
                    rec.active = Some(item.process.clone());
                }
                summary.auto_claimed_windows.push(norm_wid.clone());
                verified.insert(norm_wid, item.process);
            }
            ClaimConfidence::LegacyAccountOnly => {
                if let Some(acct) = item.account_id.and_then(|id| normalize_id(&id).ok()) {
                    summary.pending_claim_accounts.push(acct);
                }
            }
        }
    }
    Ok(())
}
