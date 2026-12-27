//! 孤儿账号目录安全清理：严核未登记、无进程占用/冲突、无高权限拒访进程后执行零穿透清理。

use crate::{
    multi_account_store as accounts,
    multi_launch::normalize_id,
    multi_process_claim::{ClaimScanReport, scan_claimable},
    runtime::MultiServices,
    storage::safe_remove::safe_remove_tree,
};

/// 核实扫描结果可安全排除指定孤儿目录被运行中进程占用（覆盖正常命中、多进程冲突与高权限拒访）。
pub(crate) fn ensure_safe_to_purge(account_id: &str, scan: &ClaimScanReport) -> Result<(), String> {
    let occupied = scan.claimed.iter().any(|item| {
        item.account_id
            .as_deref()
            .is_some_and(|id| id.eq_ignore_ascii_case(account_id))
    }) || scan
        .conflicted_account_ids
        .iter()
        .any(|id| id.eq_ignore_ascii_case(account_id));
    if occupied {
        return Err("该孤儿账号目录正被运行中的游戏进程占用，请先关闭对应窗口。".into());
    }
    if !scan.access_denied_pids.is_empty() {
        return Err(
            "检测到无法核实归属的高权限游戏进程，为避免误清运行中账号目录，请先关闭相关游戏后重试。"
                .into(),
        );
    }
    if !scan.unverified_pids.is_empty() {
        return Err(
            "检测到正在启动或暂无法核实归属的游戏进程，为保护运行中账号数据，请待游戏完全进入或关闭相关游戏后重试。"
                .into(),
        );
    }
    Ok(())
}

/// 在严格核实未登记且无运行中进程占用后，以 NTFS 重解析点零穿透方式安全清理孤儿目录。
pub fn purge_orphan_account(account_id: &str, services: &MultiServices) -> Result<(), String> {
    let account_id = normalize_id(account_id)?;
    let accounts_root = accounts::root(&services.paths);
    let _guard = services
        .account
        .0
        .lock()
        .map_err(|_| "账号档案暂不可用。")?;
    let _lock = accounts::lock(&accounts_root)?;
    let file = accounts::load(&accounts_root)?;
    if file
        .accounts
        .iter()
        .any(|record| record.id.eq_ignore_ascii_case(&account_id))
    {
        return Err("该账号仍在正式档案列表中，禁止按孤儿目录清理。".into());
    }
    let scan = scan_claimable(&services.paths, &[])?;
    ensure_safe_to_purge(&account_id, &scan)?;
    safe_remove_tree(&accounts_root.join(&account_id), &accounts_root)
}
