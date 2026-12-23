//! 确定性进程认领写入操作：负责自动接管 Level 1 进程及处理用户显式认领提交。

use super::{RecoverySummary, attach_verified_processes};
use crate::{
    multi_account_process::AccountProcess,
    multi_account_store as accounts,
    multi_launch::validate_id,
    multi_process_claim::{ClaimConfidence, scan_claimable},
    multi_process_marker::LaunchMode,
    multi_process_store as store,
    runtime::MultiServices,
    storage::config_snapshot::{self, SLOT_ACCOUNTS, SLOT_PROCESSES, SLOT_SETTINGS},
};
use serde::{Deserialize, Serialize};
use std::{collections::HashMap, fs};

/// 显式认领请求：由宿主/界面为已扫描到的运行中进程指定目标窗口标识。
#[derive(Clone, Debug, Deserialize)]
pub struct ClaimRequest {
    /// 经 `scan_claimable` 确认的目标进程编号。
    pub pid: u32,
    /// 要绑定的目标窗口 UUID（Level 1 必须与进程指纹一致，Level 2 由调用方分配）。
    pub window_id: String,
}

/// 显式认领成功后的单个窗口接管结果。
#[derive(Clone, Debug, Serialize)]
pub struct ClaimedWindow {
    /// 接管后的窗口 UUID。
    pub window_id: String,
    /// 若为账号隔离窗口，返回对应的账号 UUID。
    pub account_id: Option<String>,
    /// 已接管的游戏进程编号。
    pub pid: u32,
}

/// 当主文件与 `.previous.json` 均缺失时，尝试从跨目录影子快照还原缺失的 JSON 槽位。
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
        fs::write(&path, bytes).map_err(|error| format!("无法从快照还原 {slot}：{error}"))?;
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
    for item in scan.claimed {
        if item.mode == LaunchMode::Binding {
            continue;
        }
        match item.confidence {
            ClaimConfidence::FullDeterministic => {
                if verified.contains_key(&item.process.window_id)
                    || verified.values().any(|other| other.pid == item.process.pid)
                {
                    continue;
                }
                if let Some(account_id) = &item.account_id
                    && let Some(record) = account_file
                        .accounts
                        .iter_mut()
                        .find(|record| record.id.eq_ignore_ascii_case(account_id))
                {
                    record.active = Some(item.process.clone());
                }
                summary
                    .auto_claimed_windows
                    .push(item.process.window_id.clone());
                verified.insert(item.process.window_id.clone(), item.process);
            }
            ClaimConfidence::LegacyAccountOnly => {
                if let Some(account_id) = item.account_id {
                    summary.pending_claim_accounts.push(account_id);
                }
            }
        }
    }
    Ok(())
}

/// 按用户显式确认的认领清单，将经 PEB 实证的运行中进程写入持久表并立即接管。
pub fn claim_processes(
    services: &MultiServices,
    requests: &[ClaimRequest],
) -> Result<Vec<ClaimedWindow>, String> {
    for request in requests {
        validate_id(&request.window_id)?;
    }
    let scan = scan_claimable(&services.paths, &[])?;
    let root = store::root(&services.paths);
    let _file_lock = store::lock(&root)?;
    let _account_guard = services
        .account
        .0
        .lock()
        .map_err(|_| "账号档案暂不可用。")?;
    let account_root = accounts::root(&services.paths);
    let _account_lock = accounts::lock(&account_root)?;
    let mut proc_file = store::load(&root)?;
    let mut live_map = store::live(std::mem::take(&mut proc_file.processes))?;
    let mut account_file = accounts::load(&account_root)?;
    let mut claimed_windows = Vec::new();
    let mut newly_attached = HashMap::new();

    for request in requests {
        let Some(item) = scan
            .claimed
            .iter()
            .find(|entry| entry.process.pid == request.pid)
        else {
            return Err(format!(
                "进程 {} 未通过确定性归属校验，已拒绝认领。",
                request.pid
            ));
        };
        if !item.process.window_id.is_empty()
            && !item
                .process
                .window_id
                .eq_ignore_ascii_case(&request.window_id)
        {
            return Err("请求窗口标识与进程内核归属指纹不一致。".into());
        }
        let identity = AccountProcess {
            window_id: request.window_id.clone(),
            ..item.process.clone()
        };
        if let Some(account_id) = &item.account_id
            && let Some(record) = account_file
                .accounts
                .iter_mut()
                .find(|record| record.id.eq_ignore_ascii_case(account_id))
        {
            record.active = Some(identity.clone());
        }
        live_map.insert(identity.window_id.clone(), identity.clone());
        newly_attached.insert(identity.window_id.clone(), identity);
        claimed_windows.push(ClaimedWindow {
            window_id: request.window_id.clone(),
            account_id: item.account_id.clone(),
            pid: request.pid,
        });
    }
    proc_file.processes = live_map.into_values().collect();
    store::save(&root, &proc_file)?;
    if !account_file.accounts.is_empty() || account_root.join("accounts.json").exists() {
        accounts::save(&account_root, &account_file)?;
    }
    attach_verified_processes(services, newly_attached)?;
    let _ = config_snapshot::capture_from_storage(&services.paths);
    Ok(claimed_windows)
}
