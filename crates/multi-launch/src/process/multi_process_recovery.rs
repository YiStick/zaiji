//! 重启恢复编排：优先持久记录与备份/影子快照自愈，异常丢失时按需触发 PEB 确定性认领。

use crate::{
    multi_account_orphan::scan_orphan_ids,
    multi_account_process::AccountProcess,
    multi_account_store as accounts,
    multi_managed_process::ManagedProcess,
    multi_process_store as store,
    runtime::MultiServices,
    storage::{
        config_snapshot::{self, SLOT_ACCOUNTS, SLOT_PROCESSES},
        json_store::LoadSource,
    },
};
use serde::Serialize;
use std::{
    collections::{HashMap, HashSet},
    sync::Mutex,
};

#[path = "multi_process_recovery_claim.rs"]
mod claim_ops;
pub use claim_ops::{ClaimRequest, ClaimedWindow, claim_processes};

/// 冷启动恢复诊断与异常丢失守卫摘要，供宿主与前端只读查询。
#[derive(Clone, Debug, Default, Serialize)]
pub struct RecoverySummary {
    /// 检测到配置异常丢失或存在未认领对象时置为 `true`，阻断前端生成默认空白双窗。
    pub config_loss_guard: bool,
    /// 本次启动从同目录 `.previous.json` 自动自愈的文件槽位清单。
    pub restored_from_previous: Vec<String>,
    /// 本次启动是否从跨目录影子快照恢复了缺失配置。
    pub restored_from_snapshot: bool,
    /// 通过 PEB Level 1 完整确定性特征自动接管的窗口 UUID 清单。
    pub auto_claimed_windows: Vec<String>,
    /// 通过 PEB 仅确定账号目录、尚待用户绑定窗口卡片的账号 UUID 清单。
    pub pending_claim_accounts: Vec<String>,
    /// 未登记在 `accounts.json` 的残存孤儿账号目录 UUID 清单。
    pub orphan_account_ids: Vec<String>,
    /// 权限不足无法读取 PEB 的候选游戏进程 PID。
    pub access_denied_pids: Vec<u32>,
    /// 同账号或同窗口命中多进程时拒绝自动猜测的冲突说明。
    pub conflicts: Vec<String>,
    /// 恢复阶段保留的明确错误提示（若有）。
    pub error: Option<String>,
}

/// 线程安全的恢复摘要存储容器，由 `MultiServices` 持有。
#[derive(Default)]
pub struct RecoveryState(Mutex<RecoverySummary>);

impl RecoveryState {
    /// 读取最近一次冷启动恢复或认领更新后的诚实诊断摘要。
    pub fn summary(&self) -> RecoverySummary {
        self.0
            .lock()
            .map(|guard| guard.clone())
            .unwrap_or_else(|_| RecoverySummary {
                error: Some("恢复摘要状态不可用。".into()),
                ..RecoverySummary::default()
            })
    }

    /// 更新当前恢复摘要；锁异常时静默忽略，不中断业务。
    pub(crate) fn set(&self, summary: RecoverySummary) {
        if let Ok(mut guard) = self.0.lock() {
            *guard = summary;
        }
    }
}

/// 在音量后台和界面启动前恢复；异常留给状态查询显示，不影响其他菜单。
pub fn restore(services: &MultiServices) {
    match restore_inner(services) {
        Ok(summary) => services.recovery.set(summary),
        Err(error) => {
            if let Ok(mut slot) = services.launch.2.lock() {
                *slot = Some(format!("恢复游戏窗口失败：{error}"));
            }
            services.recovery.set(RecoverySummary {
                config_loss_guard: true,
                error: Some(error),
                ..RecoverySummary::default()
            });
        }
    }
}

/// 核心恢复管线：优先读取持久归属与快照自愈，绝不按昵称/标题/进程名猜测。
fn restore_inner(services: &MultiServices) -> Result<RecoverySummary, String> {
    let mut summary = RecoverySummary::default();
    let root = store::root(&services.paths);
    let _file_lock = store::lock(&root)?;
    let _account_guard = services
        .account
        .0
        .lock()
        .map_err(|_| "账号档案暂不可用。")?;
    let account_root = accounts::root(&services.paths);
    let _account_lock = accounts::lock(&account_root)?;
    let mut proc_loaded = store::load_with_source(&root)?;
    let mut acct_loaded = accounts::load_with_source(&account_root)?;
    let settings_missing = !services
        .paths
        .settings_dir()
        .join("multi-launch.json")
        .exists();
    if proc_loaded.source == LoadSource::Missing
        || acct_loaded.source == LoadSource::Missing
        || settings_missing
    {
        claim_ops::try_restore_from_snapshot(services, &mut summary)?;
        if summary.restored_from_snapshot {
            proc_loaded = store::load_with_source(&root)?;
            acct_loaded = accounts::load_with_source(&account_root)?;
            summary.config_loss_guard = true;
        }
    }
    if store::is_from_previous(proc_loaded.source) {
        summary.restored_from_previous.push(SLOT_PROCESSES.into());
        summary.config_loss_guard = true;
    }
    if acct_loaded.source == LoadSource::Previous {
        summary.restored_from_previous.push(SLOT_ACCOUNTS.into());
        summary.config_loss_guard = true;
    }

    let mut file = proc_loaded.value;
    let mut account_file = acct_loaded.value;
    let live_procs = store::live(std::mem::take(&mut file.processes))?;
    file.update_window = file.update_window.filter(|id| live_procs.contains_key(id));
    let mut records: Vec<AccountProcess> = live_procs.into_values().collect();
    records.extend(
        account_file
            .accounts
            .iter()
            .filter_map(|record| record.active.clone()),
    );
    let mut verified = store::live(records)?;

    let registered: HashSet<String> = account_file
        .accounts
        .iter()
        .map(|record| record.id.to_ascii_lowercase())
        .collect();
    summary.orphan_account_ids = scan_orphan_ids(&account_root, &registered)?;
    let needs_peb_scan = verified.is_empty()
        && (summary.config_loss_guard
            || !summary.orphan_account_ids.is_empty()
            || !account_file.accounts.is_empty()
            || settings_missing);
    if needs_peb_scan {
        claim_ops::adopt_deterministic_processes(
            services,
            &mut verified,
            &mut account_file,
            &mut summary,
        )?;
    }
    if !summary.orphan_account_ids.is_empty()
        || !summary.pending_claim_accounts.is_empty()
        || !summary.auto_claimed_windows.is_empty()
    {
        summary.config_loss_guard = true;
    }

    file.processes = verified.values().cloned().collect();
    if !file.processes.is_empty() || root.join("processes.json").exists() {
        store::save(&root, &file)?;
    }
    let account_dirty = summary
        .restored_from_previous
        .iter()
        .any(|s| s == SLOT_ACCOUNTS)
        || !summary.auto_claimed_windows.is_empty();
    if account_dirty
        && (!account_file.accounts.is_empty() || account_root.join("accounts.json").exists())
    {
        accounts::save(&account_root, &account_file)?;
    }
    attach_verified_processes(services, verified)?;
    if !summary.config_loss_guard {
        let _ = config_snapshot::capture_from_storage(&services.paths);
    }
    Ok(summary)
}

/// 将已核实存活的进程表写入内存 `LaunchState`，释放锁后再尽力恢复原生窗口边框以避免与窗口偏好锁产生 AB-BA 死锁。
pub(super) fn attach_verified_processes(
    services: &MultiServices,
    verified: HashMap<String, AccountProcess>,
) -> Result<(), String> {
    let mut pids = Vec::with_capacity(verified.len());
    {
        let mut processes = services.launch.0.lock().map_err(|_| "启动状态不可用。")?;
        for (id, identity) in verified {
            pids.push(identity.pid);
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
    for pid in pids {
        if let Some(hwnd) = crate::multi_window::find_main_window(pid)
            && let Err(error) = crate::multi_window_frame::prepare(hwnd)
        {
            crate::logging::warn("multi", &format!("恢复游戏窗口边框失败：{error}"));
        }
    }
    Ok(())
}
