//! 确定性进程显式认领提交：放行已转正绑定窗口、清理死首窗毒丸与跨账号陈旧占用后原子接管。

use super::adopt_ops::{
    attach_verified_processes, can_claim_as_managed_window, purge_cross_account_stale_active,
};
use crate::{
    multi_account_process::AccountProcess,
    multi_account_store as accounts,
    multi_launch::normalize_id,
    multi_process_claim::scan_claimable,
    multi_process_store as store,
    runtime::MultiServices,
    storage::{config_snapshot, json_store::write_atomic_synced},
};
use serde::{Deserialize, Serialize};
use std::{
    collections::{HashMap, HashSet},
    fs,
};

/// 显式认领请求：由宿主/界面为已扫描到的运行中进程指定目标窗口标识。
#[derive(Clone, Debug, Deserialize)]
pub struct ClaimRequest {
    pub pid: u32,
    pub window_id: String,
}

/// 显式认领成功后的单个窗口接管结果。
#[derive(Clone, Debug, Serialize)]
pub struct ClaimedWindow {
    pub window_id: String,
    pub account_id: Option<String>,
    pub pid: u32,
}

/// 归一化并校验显式认领请求列表，拦截重复 PID 或重复目标窗口标识。
fn normalize_requests(requests: &[ClaimRequest]) -> Result<Vec<(u32, String)>, String> {
    let (mut seen_pids, mut seen_wids) = (HashSet::new(), HashSet::new());
    let mut out = Vec::with_capacity(requests.len());
    for req in requests {
        let norm_wid = normalize_id(&req.window_id)?;
        if !seen_pids.insert(req.pid) {
            return Err(format!("认领请求包含重复进程 {}。", req.pid));
        }
        if !seen_wids.insert(norm_wid.clone()) {
            return Err("认领请求包含重复窗口标识。".into());
        }
        out.push((req.pid, norm_wid));
    }
    Ok(out)
}

/// 按用户显式确认的认领清单，校验唯一性与非绑定模式后写入持久表并立即接管。
pub fn claim_processes(
    services: &MultiServices,
    requests: &[ClaimRequest],
) -> Result<Vec<ClaimedWindow>, String> {
    let normalized_reqs = normalize_requests(requests)?;
    let scan = scan_claimable(&services.paths, &[])?;
    let mut claimed_windows = Vec::with_capacity(normalized_reqs.len());
    let mut newly_attached = HashMap::with_capacity(normalized_reqs.len());
    {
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
        proc_file.update_window = proc_file
            .update_window
            .and_then(|id| normalize_id(&id).ok())
            .filter(|id| live_map.contains_key(id));
        let mut account_file = accounts::load(&account_root)?;

        for (pid, norm_wid) in normalized_reqs {
            let Some(item) = scan.claimed.iter().find(|entry| entry.process.pid == pid) else {
                return Err(format!("进程 {pid} 未通过确定性归属校验，已拒绝认领。"));
            };
            if !can_claim_as_managed_window(
                &account_file,
                item.account_id.as_deref(),
                item.mode,
                services,
                &norm_wid,
            ) {
                return Err("专用扫码绑定窗口不支持认领为常规多开窗口。".into());
            }
            if !item.process.window_id.is_empty()
                && !item.process.window_id.eq_ignore_ascii_case(&norm_wid)
            {
                return Err("请求窗口标识与进程内核归属指纹不一致。".into());
            }
            if live_map
                .values()
                .any(|o| o.pid == pid && o.window_id != norm_wid)
            {
                return Err(format!("进程 {pid} 已被其他窗口占用，已拒绝重复认领。"));
            }
            if live_map.get(&norm_wid).is_some_and(|o| o.pid != pid) {
                return Err("目标窗口已关联其他运行中的游戏进程，请先刷新状态。".into());
            }
            if !live_map.contains_key(&norm_wid) && live_map.len() >= 100 {
                return Err("托管窗口数量已达上限（100）。".into());
            }
            let norm_acct = item
                .account_id
                .as_deref()
                .and_then(|id| normalize_id(id).ok());
            let identity = AccountProcess {
                window_id: norm_wid.clone(),
                ..item.process.clone()
            };
            purge_cross_account_stale_active(
                &mut account_file,
                norm_acct.as_deref(),
                &norm_wid,
                pid,
            );
            if let Some(ref acct_id) = norm_acct
                && let Some(rec) = account_file
                    .accounts
                    .iter_mut()
                    .find(|r| r.id.eq_ignore_ascii_case(acct_id))
            {
                rec.active = Some(identity.clone());
            }
            live_map.insert(norm_wid.clone(), identity.clone());
            newly_attached.insert(norm_wid.clone(), identity);
            claimed_windows.push(ClaimedWindow {
                window_id: norm_wid,
                account_id: norm_acct,
                pid,
            });
        }
        let prev_proc_bytes = fs::read(root.join("processes.json")).ok();
        proc_file.processes = live_map.into_values().collect();
        store::save(&root, &proc_file)?;
        if (!account_file.accounts.is_empty() || account_root.join("accounts.json").exists())
            && let Err(err) = accounts::save(&account_root, &account_file)
        {
            let proc_path = root.join("processes.json");
            let _ = match prev_proc_bytes {
                Some(bytes) => {
                    write_atomic_synced(&proc_path, &bytes, "回滚窗口进程记录").map(|_| ())
                }
                None => fs::remove_file(&proc_path).map_err(|e| e.to_string()),
            };
            return Err(err);
        }
    }
    attach_verified_processes(services, newly_attached)?;
    let _ = config_snapshot::capture_from_storage(&services.paths);
    Ok(claimed_windows)
}

#[cfg(test)]
#[path = "multi_lifecycle_matrix_tests.rs"]
mod lifecycle_matrix_tests;
