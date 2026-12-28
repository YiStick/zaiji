//! 孤儿账号目录确定性重挂实现：登记回档案、按需修复壳层并按统一锁序原子同步运行中进程。

use super::ReattachResult;
use crate::launch::multi_instance_repair::repair_instance_shell;
use crate::multi_account_process::AccountProcess;
use crate::multi_account_store::{self as accounts, AccountRecord};
use crate::multi_managed_process::ManagedProcess;
use crate::storage::{
    config_snapshot, json_store::write_atomic_synced, reparse_guard::is_forbidden_reparse,
};
use crate::{multi_launch::normalize_id, multi_process_claim::scan_claimable};
use crate::{
    multi_process_marker::LaunchMode, multi_process_store as processes, runtime::MultiServices,
};
use std::{fs, io::ErrorKind, path::Path};

/// 逐级校验孤儿根目录及已存在的 `profile`、`profile/game` 子目录均为非联接实体目录。
#[rustfmt::skip]
fn verify_orphan_tree(target_dir: &Path) -> Result<(bool, bool), String> {
    let check_opt = |path: &Path, missing_err: Option<&str>| match fs::symlink_metadata(path) {
        Ok(m) if m.is_dir() && !is_forbidden_reparse(path, &m) => Ok(true),
        Ok(_) => Err("孤儿账号目录或内部路径不是独立实体目录，已拒绝重挂。".into()),
        Err(e) if e.kind() == ErrorKind::NotFound => missing_err.map_or(Ok(false), |m| Err(m.into())),
        Err(e) => Err(format!("无法检查孤儿账号目录：{e}")),
    };
    check_opt(target_dir, Some("待重挂的孤儿账号目录不存在。"))?;
    let has_profile = check_opt(&target_dir.join("profile"), None)?;
    Ok((has_profile, has_profile && check_opt(&target_dir.join("profile/game"), None)?))
}

/// 将运行中孤儿进程登记到 `processes.json`，返回写入前的原始字节以便后续档案保存失败时原子回滚。
fn stage_process_record(
    proc_root: &Path,
    identity: &AccountProcess,
) -> Result<Option<Vec<u8>>, String> {
    let mut proc_file = processes::load(proc_root)?;
    let prev_bytes = fs::read(proc_root.join("processes.json")).ok();
    let mut live_map = processes::live(std::mem::take(&mut proc_file.processes))?;
    proc_file.update_window = proc_file
        .update_window
        .and_then(|id| normalize_id(&id).ok())
        .filter(|id| live_map.contains_key(id));
    if live_map
        .values()
        .any(|o| o.pid == identity.pid && o.window_id != identity.window_id)
    {
        return Err("该孤儿账号的游戏进程已被其他窗口占用，已拒绝重挂绑定。".into());
    }
    if live_map
        .get(&identity.window_id)
        .is_some_and(|o| o.pid != identity.pid)
    {
        return Err("目标窗口已关联其他运行中的游戏进程，请先刷新状态。".into());
    }
    if !live_map.contains_key(&identity.window_id) && live_map.len() >= 100 {
        return Err("托管窗口数量已达上限（100）。".into());
    }
    live_map.insert(identity.window_id.clone(), identity.clone());
    proc_file.processes = live_map.into_values().collect();
    processes::save(proc_root, &proc_file)?;
    Ok(prev_bytes)
}

/// 将指定孤儿目录确定性重挂回 `accounts.json`；若正被游戏占用且提供 `window_id` 则按统一锁序原子接管进程。
#[rustfmt::skip]
pub fn reattach_orphan_account(
    account_id: &str, label: Option<String>, game_root: Option<&Path>,
    window_id: Option<String>, services: &MultiServices,
) -> Result<ReattachResult, String> {
    let account_id = normalize_id(account_id)?;
    let window_id = window_id.as_deref().map(normalize_id).transpose()?;
    let accounts_root = accounts::root(&services.paths);
    let target_dir = accounts_root.join(&account_id);
    let (_, has_game) = verify_orphan_tree(&target_dir)?;

    let matched_live = scan_claimable(&services.paths, &[])?.claimed.into_iter().find(|it| {
        it.account_id.as_deref().is_some_and(|id| id.eq_ignore_ascii_case(&account_id))
    });
    let running_pid = matched_live.as_ref().map(|item| item.process.pid);
    if let (Some(item), Some(wid)) = (matched_live.as_ref(), window_id.as_deref())
        && !item.process.window_id.is_empty()
        && !item.process.window_id.eq_ignore_ascii_case(wid)
    {
        return Err("请求窗口标识与运行中孤儿进程的内核指纹不一致。".into());
    }
    let watched_binding_wid = matched_live
        .as_ref()
        .filter(|item| item.mode == LaunchMode::Binding)
        .and_then(|item| normalize_id(&item.process.window_id).ok())
        .filter(|wid| services.binding_watch.is_watching(&account_id, wid));
    let active_binding_watch = watched_binding_wid.is_some();
    let resolved_window_id = if active_binding_watch {
        None
    } else if window_id.is_some() {
        window_id
    } else {
        matched_live.as_ref().map(|i| i.process.window_id.as_str()).filter(|w| !w.is_empty()).map(normalize_id).transpose()?
    };
    let game_sub = target_dir.join("profile/game");
    let shell_repaired = game_root
        .filter(|_| has_game)
        .map(|root| repair_instance_shell(root, &game_sub, running_pid.is_some()))
        .transpose()?;
    let target_wid = resolved_window_id.clone().or(watched_binding_wid.clone());
    let active_process = matched_live
        .zip(target_wid)
        .map(|(item, wid)| AccountProcess { window_id: wid, ..item.process });
    let final_label = label
        .map(|text| text.trim().to_owned())
        .filter(|text| !text.is_empty())
        .unwrap_or_else(|| format!("已恢复账号 ({})", &account_id[..8]));
    accounts::validate_label(&final_label)?;

    {
        let proc_root = processes::root(&services.paths);
        let _proc_lock = processes::lock(&proc_root)?;
        let _guard = services.account.0.lock().map_err(|_| "账号档案暂不可用。")?;
        let _acct_lock = accounts::lock(&accounts_root)?;
        let mut acct_file = accounts::load(&accounts_root)?;
        if acct_file.accounts.iter().any(|r| r.id == account_id) {
            return Err("该账号档案已在列表中，无需重复重挂。".into());
        }
        if acct_file.accounts.len() >= 50 {
            return Err("最多保存 50 个账号档案。".into());
        }
        let orig_proc = active_process.as_ref().map(|id| stage_process_record(&proc_root, id)).transpose()?;
        if let Some(ref p) = active_process {
            for rec in &mut acct_file.accounts {
                if rec.active.as_ref().is_some_and(|a| a.pid == p.pid || a.window_id.eq_ignore_ascii_case(&p.window_id)) {
                    rec.active = None;
                }
            }
        }
        acct_file.accounts.push(AccountRecord {
            id: account_id.clone(), label: final_label, role: None, active: active_process.clone(),
            expected_role: None, binding_window_id: watched_binding_wid, binding_verified: false,
            auto_label: true, binding_logged_in: false, binding_closed: false,
            binding_reminded: false, binding_error: None,
        });
        if let Err(err) = accounts::save(&accounts_root, &acct_file) {
            if let Some(prev_opt) = orig_proc {
                let p = proc_root.join("processes.json");
                let _ = match prev_opt {
                    Some(b) => write_atomic_synced(&p, &b, "回滚窗口进程记录").map(|_| ()),
                    None => fs::remove_file(&p).map_err(|e| e.to_string()),
                };
            }
            return Err(err);
        }
    }
    if let Some(id) = active_process {
        {
            let mut map = services.launch.0.lock().map_err(|_| "启动状态不可用。")?;
            let child = map.remove(&id.window_id).and_then(|mut prev| {
                if (prev.identity.pid, prev.identity.created) == (id.pid, id.created) {
                    prev.child.take()
                } else {
                    if let Some(mut stale) = prev.child.take() { let _ = stale.try_wait(); }
                    None
                }
            });
            let recovered = child.is_none();
            map.insert(id.window_id.clone(), ManagedProcess { child, identity: id.clone(), recovered });
        }
        if let Some(hwnd) = crate::multi_window::find_main_window(id.pid)
            && crate::multi_window::verify_window_belongs_to(hwnd, &id).unwrap_or(false)
            && let Err(e) = crate::multi_window_frame::prepare(hwnd)
        {
            crate::logging::warn("multi", &format!("恢复游戏窗口边框失败：{e}"));
        }
    }
    let _ = config_snapshot::capture_from_storage(&services.paths);
    #[rustfmt::skip]
    let out = ReattachResult { account_id, window_id: resolved_window_id, running_pid, shell_repaired };
    Ok(out)
}

#[cfg(test)]
#[path = "multi_account_orphan_reattach_tests.rs"]
mod tests;
