//! 首窗引擎热更新等待、进程持久化登记与自重启后的三端状态同步辅助。

use super::{LaunchResult, batch};
use crate::{
    multi_account_process::AccountProcess,
    multi_account_store as accounts,
    multi_game_update::{
        FailedWatchStatus, UpdateOutcome, UpdateStage, UpdateWatch, UpdateWeek, close_updated,
    },
    multi_launch_phases::LaunchPhases,
    multi_managed_process::ManagedProcess,
    multi_process_store::{self as store, ProcessFile},
    runtime::MultiServices,
};
use std::{
    collections::{HashMap, HashSet},
    path::Path,
    process::Child,
};

/// 采集新拉起游戏进程身份，落盘 `processes.json`、触发影子快照并写入内存 `LaunchState`。
#[rustfmt::skip]
#[allow(clippy::too_many_arguments)]
pub(super) fn register_spawned_process(
    mut child: Child, id: &str, check_update: bool, mut records: HashMap<String, AccountProcess>,
    file: &mut ProcessFile, registry_root: &Path, services: &MultiServices, phases: &mut LaunchPhases,
) -> Result<(AccountProcess, HashSet<u32>), String> {
    let pid = child.id();
    let commit = (|| {
        let cp = std::time::Instant::now();
        let identity = crate::multi_account_process::inspect(pid, id.to_owned())?
            .ok_or("游戏启动后已退出。")?;
        phases.identity_ms = cp.elapsed().as_secs_f64() * 1000.0;
        let cp = std::time::Instant::now();
        records.insert(id.to_owned(), identity.clone());
        file.processes = records.into_values().collect();
        file.update_window = check_update.then(|| id.to_owned());
        store::save(registry_root, file)?;
        let _ = crate::storage::config_snapshot::capture_from_storage(&services.paths);
        phases.registry_write_ms = cp.elapsed().as_secs_f64() * 1000.0;
        Ok::<_, String>(identity)
    })();
    let identity = match commit {
        Ok(identity) => identity,
        Err(error) => {
            let _ = child.kill();
            let _ = child.wait();
            return Err(error);
        }
    };
    let mut other_managed_pids = HashSet::new();
    match services.launch.0.lock() {
        Ok(mut processes) => {
            for (wid, mp) in processes.iter() {
                if wid != id {
                    other_managed_pids.insert(mp.identity.pid);
                }
            }
            #[rustfmt::skip]
            processes.insert(id.to_owned(), ManagedProcess { child: Some(child), identity: identity.clone(), recovered: false });
            Ok((identity, other_managed_pids))
        }
        Err(_) => {
            let _ = child.kill();
            let _ = child.wait();
            Err("无法登记启动进程，已回收本次窗口。".into())
        }
    }
}

/// 清理已确认退出的首窗进程句柄、`processes.json` 中的 `update_window` 毒丸、账号 `active` 占用及影子快照。
#[rustfmt::skip]
fn cleanup_closed_update_window(
    id: &str, closed: &AccountProcess, original: &AccountProcess,
    account_id: Option<&str>, registry_root: &Path, services: &MultiServices,
) {
    for target in [closed, original] {
        if let Some(mut child) = services.launch.take_matching(id, target) {
            let _ = child.try_wait();
        }
    }
    let _ = store::clear_closed_update_window(registry_root, id, closed);
    if closed != original {
        let _ = store::clear_closed_update_window(registry_root, id, original);
    }
    if let Some(acct_id) = account_id
        && let Ok(_guard) = services.account.0.lock()
    {
        let acct_root = accounts::root(&services.paths);
        if let Ok(_lock) = accounts::lock(&acct_root)
            && let Ok(mut acct_file) = accounts::load(&acct_root)
            && let Some(rec) = acct_file.accounts.iter_mut().find(|r| r.id.eq_ignore_ascii_case(acct_id))
            && matches!(rec.active.as_ref(), Some(cur) if cur == closed || cur == original)
        {
            rec.active = None;
            let _ = accounts::save(&acct_root, &acct_file);
        }
    }
    let _ = crate::storage::config_snapshot::capture_from_storage(&services.paths);
}

/// 当引擎发生同实例自重启（`P1 -> P2`）时，同步更新内存 `LaunchState`、`accounts.json` 及可选 `processes.json`。
#[rustfmt::skip]
fn sync_restarted_identity(
    id: &str, original: &AccountProcess, restarted: &AccountProcess,
    account_id: Option<&str>, registry_root: Option<&Path>, services: &MultiServices,
) {
    if let Some(reg_root) = registry_root
        && let Ok(_plock) = store::lock(reg_root)
        && let Ok(mut pfile) = store::load(reg_root)
        && let Some(slot) = pfile.processes.iter_mut().find(|p| p.window_id.eq_ignore_ascii_case(id) && p.pid == original.pid)
    {
        *slot = AccountProcess { window_id: slot.window_id.clone(), ..restarted.clone() };
        let _ = store::save(reg_root, &pfile);
    }
    if let Some(acct_id) = account_id
        && let Ok(_guard) = services.account.0.lock()
    {
        let acct_root = accounts::root(&services.paths);
        if let Ok(_lock) = accounts::lock(&acct_root)
            && let Ok(mut acct_file) = accounts::load(&acct_root)
            && let Some(rec) = acct_file.accounts.iter_mut().find(|r| r.id.eq_ignore_ascii_case(acct_id))
            && rec.active.as_ref() == Some(original)
        {
            rec.active = Some(restarted.clone());
            let _ = accounts::save(&acct_root, &acct_file);
        }
    }
    if let Ok(mut processes) = services.launch.0.lock() {
        processes.insert(id.to_owned(), ManagedProcess { child: None, identity: restarted.clone(), recovered: true });
    }
    if registry_root.is_some() {
        let _ = crate::storage::config_snapshot::capture_from_storage(&services.paths);
    }
}

/// 等待首窗热更新完成；若中途确认完全退出则清理 `update_window` 毒丸，若自重启新进程存活则同步三端身份。
#[rustfmt::skip]
#[allow(clippy::too_many_arguments)]
pub(super) fn finalize_update_watch(
    mut watch: UpdateWatch, identity: &AccountProcess, other_managed_pids: &HashSet<u32>,
    id: &str, account_id: Option<&str>, batch_token: Option<&str>, registry_root: &Path,
    game_root: &Path, check_week: Option<UpdateWeek>, services: &MultiServices,
    notify: &mut dyn FnMut(UpdateStage),
) -> Result<Option<LaunchResult>, String> {
    let completed = match watch.wait(identity, other_managed_pids, notify) {
        Ok(done) => done,
        Err(error) => {
            match watch.inspect_after_error(identity, other_managed_pids) {
                FailedWatchStatus::ConfirmedClosed => {
                    cleanup_closed_update_window(id, identity, identity, account_id, registry_root, services);
                }
                FailedWatchStatus::RestartedAlive(restarted) => {
                    sync_restarted_identity(id, identity, &restarted, account_id, Some(registry_root), services);
                }
                FailedWatchStatus::KeepExisting => {}
            }
            return Err(error);
        }
    };
    if completed.process != *identity {
        sync_restarted_identity(id, identity, &completed.process, account_id, None, services);
    }
    store::record_update_check(registry_root, identity, &completed.process, game_root, check_week, completed.outcome)?;
    if completed.outcome == UpdateOutcome::Updated {
        notify(UpdateStage::Closing);
        close_updated(&completed.process)
            .map_err(|error| format!("游戏已更新，请关闭首窗后重新启动多开。{error}"))?;
        cleanup_closed_update_window(id, &completed.process, identity, account_id, registry_root, services);
        if let Some(token) = batch_token {
            batch::release(&services.launch, token)?;
        }
        return Ok(Some(LaunchResult::Updated { restart_required: true }));
    }
    Ok(None)
}

#[cfg(test)]
#[path = "multi_launch_update_sync_tests.rs"]
mod tests;
