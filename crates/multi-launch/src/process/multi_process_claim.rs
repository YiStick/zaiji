//! 零猜测确定性进程认领引擎：按需扫描系统游戏进程并执行 PEB 强系统特征 1:1 认领。

use crate::{
    multi_account_process::{self, AccountProcess},
    multi_process_marker::LaunchMode,
    multi_process_peb::{PebReadOutcome, inspect_peb},
    multi_process_snapshot::process_snapshot,
    runtime::StoragePaths,
};
use serde::{Deserialize, Serialize};
use std::{
    collections::{BTreeMap, HashMap},
    path::PathBuf,
};

#[path = "multi_process_claim_match.rs"]
mod matcher;

/// 确定性认领置信分级，区分含完整窗口标识的新进程与仅确定账号目录的历史旧进程。
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ClaimConfidence {
    /// 携带已交叉校验的 `ZAIJI_MANAGED_WINDOW_ID` 或常规实例目录，可直接无损接管。
    FullDeterministic,
    /// 无窗口指纹，但 `USERPROFILE`/`APPDATA`/`CWD` 精确命中本客户端账号目录，待绑定窗口卡片。
    LegacyAccountOnly,
}

/// 单条经内核级 PEB 交叉校验通过的可认领运行中游戏进程。
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct ClaimedProcess {
    /// 经系统核实的进程身份（`LegacyAccountOnly` 时 `window_id` 为空串，绝不伪造）。
    pub process: AccountProcess,
    /// 确定的隔离账号 UUID（常规未绑定窗口为 `None`）。
    pub account_id: Option<String>,
    /// 进程启动模式（区分账号窗、常规窗与专用扫码绑定窗）。
    pub mode: LaunchMode,
    /// 确定性认领等级。
    pub confidence: ClaimConfidence,
    /// 隔离账号的 `profile` 实体目录（仅账号窗存在）。
    pub profile_dir: Option<PathBuf>,
    /// 进程对应的独立游戏实例工作目录。
    pub instance_dir: PathBuf,
}

/// 一次按需确定性扫描的完整诚实诊断报告。
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct ClaimScanReport {
    /// 无冲突且经交叉校验通过的候选认领进程列表。
    pub claimed: Vec<ClaimedProcess>,
    /// 同账号或同窗口命中多进程的冲突说明（冲突项绝不自动猜测认领）。
    pub conflicts: Vec<String>,
    /// 因权限不足（例如管理员启动的游戏）无法只读查证的候选 PID。
    pub access_denied_pids: Vec<u32>,
    /// 存活但因异架构或系统调用异常暂未完成 PEB 归属核查的候选游戏 PID（孤儿清理按未知阻断）。
    #[serde(default)]
    pub unverified_pids: Vec<u32>,
    /// 确认不属于本客户端的外部游戏进程 PID（零触碰）。
    pub ignored_external_pids: Vec<u32>,
    /// 本次扫描因账号或窗口冲突而被剔出 `claimed` 的所有账号 UUID（仅供核心层安全拦截，不改变外部 JSON）。
    #[serde(skip)]
    pub(crate) conflicted_account_ids: Vec<String>,
    /// 本次扫描因账号或窗口冲突而被剔出 `claimed` 的所有窗口 UUID（仅供核心层安全拦截，不改变外部 JSON）。
    #[serde(skip)]
    pub(crate) conflicted_window_ids: Vec<String>,
}

/// 剔除同账号或同窗口被多个存活进程占用的冲突条目，严禁擅自猜测选其一。
pub(crate) fn resolve_conflicts(
    candidates: Vec<ClaimedProcess>,
) -> (Vec<ClaimedProcess>, Vec<String>, Vec<String>, Vec<String>) {
    let mut by_account: BTreeMap<String, Vec<u32>> = BTreeMap::new();
    let mut by_window: HashMap<String, Vec<u32>> = HashMap::new();
    for item in &candidates {
        if let Some(account_id) = &item.account_id {
            by_account
                .entry(account_id.to_ascii_lowercase())
                .or_default()
                .push(item.process.pid);
        }
        if !item.process.window_id.is_empty() {
            by_window
                .entry(item.process.window_id.to_ascii_lowercase())
                .or_default()
                .push(item.process.pid);
        }
    }
    let mut conflicts = Vec::new();
    for (account_id, pids) in &by_account {
        if pids.len() > 1 {
            conflicts.push(format!(
                "账号目录 {account_id} 同时命中多个运行中进程：{pids:?}"
            ));
        }
    }
    for (window_id, pids) in &by_window {
        if pids.len() > 1 {
            conflicts.push(format!(
                "窗口标识 {window_id} 同时命中多个运行中进程：{pids:?}"
            ));
        }
    }
    let mut clean = Vec::new();
    let mut conflicted_accounts = Vec::new();
    let mut conflicted_windows = Vec::new();
    for item in candidates {
        let account_ok = item
            .account_id
            .as_ref()
            .is_none_or(|id| by_account.get(&id.to_ascii_lowercase()).map_or(0, Vec::len) <= 1);
        let window_ok = item.process.window_id.is_empty()
            || by_window
                .get(&item.process.window_id.to_ascii_lowercase())
                .map_or(0, Vec::len)
                <= 1;
        if account_ok && window_ok {
            clean.push(item);
        } else {
            if let Some(account_id) = item.account_id {
                let lower = account_id.to_ascii_lowercase();
                if !conflicted_accounts.contains(&lower) {
                    conflicted_accounts.push(lower);
                }
            }
            if !item.process.window_id.is_empty() {
                let lower_w = item.process.window_id.to_ascii_lowercase();
                if !conflicted_windows.contains(&lower_w) {
                    conflicted_windows.push(lower_w);
                }
            }
        }
    }
    (clean, conflicts, conflicted_accounts, conflicted_windows)
}

/// 按需扫描系统中的阴阳师进程并执行 PEB 确定性归属认领（严禁在常规轮询中常驻调用）。
pub fn scan_claimable(
    paths: &StoragePaths,
    known_game_roots: &[PathBuf],
) -> Result<ClaimScanReport, String> {
    let entries = process_snapshot().map_err(|error| format!("无法枚举系统进程：{error}"))?;
    let mut report = ClaimScanReport::default();
    let mut raw_claimed = Vec::new();
    for entry in entries {
        if !matcher::is_game_image(entry.image_name.as_deref()) {
            continue;
        }
        let identity = match multi_account_process::inspect(entry.pid, String::new()) {
            Ok(Some(identity)) => identity,
            Ok(None) => continue,
            Err(_) => {
                // 权限不足等只读查证失败必须保留在 access_denied_pids，防止绕过孤儿清理保护。
                report.access_denied_pids.push(entry.pid);
                continue;
            }
        };
        match inspect_peb(identity.pid, identity.created, &identity.image) {
            PebReadOutcome::Ok(peb) => {
                if let Some(matched) = matcher::classify_process(
                    identity.pid,
                    identity.created,
                    identity.image,
                    &peb,
                    &paths.app_data_dir,
                    known_game_roots,
                ) {
                    raw_claimed.push(matched);
                } else {
                    report.ignored_external_pids.push(entry.pid);
                }
            }
            PebReadOutcome::AccessDenied => report.access_denied_pids.push(entry.pid),
            PebReadOutcome::Exited => {}
            PebReadOutcome::UnsupportedArch | PebReadOutcome::Failed(_) => {
                report.unverified_pids.push(entry.pid);
            }
        }
    }
    let (claimed, conflicts, conflicted_accounts, conflicted_windows) =
        resolve_conflicts(raw_claimed);
    report.claimed = claimed;
    report.conflicts = conflicts;
    report.conflicted_account_ids = conflicted_accounts;
    report.conflicted_window_ids = conflicted_windows;
    Ok(report)
}

#[cfg(test)]
#[path = "multi_process_claim_tests.rs"]
mod tests;
