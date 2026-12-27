//! 首窗引擎热更新等待、进程持久化登记与自重启后的三端状态同步辅助。

use super::{LaunchResult, batch};
use crate::{
    multi_account_process::{self, AccountProcess},
    multi_account_store as accounts,
    multi_game_update::{UpdateOutcome, UpdateStage, UpdateWatch, UpdateWeek, close_updated},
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
#[allow(clippy::too_many_arguments)]
pub(super) fn register_spawned_process(
    mut child: Child,
    id: &str,
    check_update: bool,
    mut records: HashMap<String, AccountProcess>,
    file: &mut ProcessFile,
    registry_root: &Path,
    services: &MultiServices,
    phases: &mut LaunchPhases,
) -> Result<(AccountProcess, HashSet<u32>), String> {
    let pid = child.id();
    let commit = (|| {
        let cp = std::time::Instant::now();
        let identity =
            multi_account_process::inspect(pid, id.to_owned())?.ok_or("游戏启动后已退出。")?;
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
            processes.insert(
                id.to_owned(),
                ManagedProcess {
                    child: Some(child),
                    identity: identity.clone(),
                    recovered: false,
                },
            );
            Ok((identity, other_managed_pids))
        }
        Err(_) => {
            let _ = child.kill();
            let _ = child.wait();
            Err("无法登记启动进程，已回收本次窗口。".into())
        }
    }
}

/// 等待首窗热更新完成；若引擎发生同实例自重启，先同步 `LaunchState` 与账号占用再尝试优雅关闭首窗。
#[allow(clippy::too_many_arguments)]
pub(super) fn finalize_update_watch(
    mut watch: UpdateWatch,
    identity: &AccountProcess,
    other_managed_pids: &HashSet<u32>,
    id: &str,
    account_id: Option<&str>,
    batch_token: Option<&str>,
    registry_root: &Path,
    game_root: &Path,
    check_week: Option<UpdateWeek>,
    services: &MultiServices,
    notify: &mut dyn FnMut(UpdateStage),
) -> Result<Option<LaunchResult>, String> {
    let completed = watch.wait(identity, other_managed_pids, notify)?;
    if completed.process != *identity {
        if let Ok(mut processes) = services.launch.0.lock() {
            processes.insert(
                id.to_owned(),
                ManagedProcess {
                    child: None,
                    identity: completed.process.clone(),
                    recovered: true,
                },
            );
        }
        if let Some(acct_id) = account_id
            && let Ok(_guard) = services.account.0.lock()
        {
            let acct_root = accounts::root(&services.paths);
            if let Ok(_lock) = accounts::lock(&acct_root)
                && let Ok(mut acct_file) = accounts::load(&acct_root)
                && let Some(rec) = acct_file.accounts.iter_mut().find(|r| r.id == acct_id)
                && rec.active.as_ref() == Some(identity)
            {
                rec.active = Some(completed.process.clone());
                let _ = accounts::save(&acct_root, &acct_file);
            }
        }
    }
    store::record_update_check(
        registry_root,
        identity,
        &completed.process,
        game_root,
        check_week,
        completed.outcome,
    )?;
    if completed.outcome == UpdateOutcome::Updated {
        notify(UpdateStage::Closing);
        close_updated(&completed.process)
            .map_err(|error| format!("游戏已更新，请关闭首窗后重新启动多开。{error}"))?;
        if let Ok(mut processes) = services.launch.0.lock()
            && let Some(mut removed) = processes.remove(id)
            && let Some(mut child) = removed.child.take()
        {
            let _ = child.try_wait();
        }
        let _ = store::clear_closed_update_window(registry_root, id, &completed.process);
        if let Some(acct_id) = account_id
            && let Ok(_guard) = services.account.0.lock()
        {
            let acct_root = accounts::root(&services.paths);
            if let Ok(_lock) = accounts::lock(&acct_root)
                && let Ok(mut acct_file) = accounts::load(&acct_root)
                && let Some(rec) = acct_file.accounts.iter_mut().find(|r| r.id == acct_id)
                && matches!(
                    rec.active.as_ref(),
                    Some(cur) if cur == &completed.process || cur == identity
                )
            {
                rec.active = None;
                let _ = accounts::save(&acct_root, &acct_file);
            }
        }
        if let Some(token) = batch_token {
            batch::release(&services.launch, token)?;
        }
        return Ok(Some(LaunchResult::Updated {
            restart_required: true,
        }));
    }
    Ok(None)
}
