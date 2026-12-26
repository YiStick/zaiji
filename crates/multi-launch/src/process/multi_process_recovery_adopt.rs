//! 冷启动影子快照还原与按需 PEB Level 1/2 确定性进程自动接管辅助。

use super::RecoverySummary;
use crate::{
    multi_account_process::AccountProcess,
    multi_account_store as accounts,
    multi_launch::normalize_id,
    multi_managed_process::ManagedProcess,
    multi_process_claim::{ClaimConfidence, scan_claimable},
    multi_process_marker::LaunchMode,
    multi_process_store as store,
    runtime::MultiServices,
    storage::{
        config_snapshot::{self, SLOT_ACCOUNTS, SLOT_PROCESSES, SLOT_SETTINGS},
        json_store::write_atomic_synced,
    },
};
use std::collections::HashMap;

/// 将已核实存活的进程表写入内存 `LaunchState`，释放锁后再经三重核验恢复原生窗口边框。
pub(super) fn attach_verified_processes(
    services: &MultiServices,
    verified: HashMap<String, AccountProcess>,
) -> Result<(), String> {
    let mut identities = Vec::with_capacity(verified.len());
    {
        let mut processes = services.launch.0.lock().map_err(|_| "启动状态不可用。")?;
        for (id, identity) in verified {
            identities.push(identity.clone());
            processes.insert(
                id,
                ManagedProcess {
                    child: None,
                    identity,
                    recovered: true,
                },
            );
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
    let targets = [
        (
            SLOT_PROCESSES,
            services.paths.windows_dir().join("processes.json"),
        ),
        (
            SLOT_ACCOUNTS,
            services.paths.accounts_dir().join("accounts.json"),
        ),
        (
            SLOT_SETTINGS,
            services.paths.settings_dir().join("multi-launch.json"),
        ),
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

/// 执行按需 PEB 确定性认领：仅自动接管 Level 1 非绑定进程，Level 2 记录待用户确认。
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
        if item.mode == LaunchMode::Binding {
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
