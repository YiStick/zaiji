// 单窗与批量共用身份登记，首窗更新确认之前通过持久记录阻塞其他启动。
use super::{apply_dpi, batch, check_root, normalize_id};
use crate::{
    multi_game_update::{UpdateStage, UpdateWatch, UpdateWeek, preflight_engine_patch},
    multi_instance::prepare_instance,
    multi_process_store as store,
    multi_resource_repair::repair_existing,
    runtime::MultiServices,
};
use serde::Serialize;
use std::{path::Path, process::Command, time::SystemTime};

#[path = "multi_launch_update_sync.rs"]
mod update_sync;

/// 开窗成功返回原进程编号。首窗更新完成并关闭时，返回需要重新启动的通知。
#[derive(Serialize)]
#[serde(untagged)]
pub enum LaunchResult {
    Started(u32),
    Updated {
        #[serde(rename = "restartRequired")]
        restart_required: bool,
    },
}

/// 参数与启动入口逐项对应；notify 开启首窗检查并报告状态，扫码绑定传 None。
#[rustfmt::skip]
#[allow(clippy::too_many_arguments)]
pub fn launch_recorded(
    root: String, id: String, high_dpi: Option<bool>, account_id: Option<String>,
    batch_token: Option<String>, initial_size: Option<crate::multi_launch_size::LaunchSize>,
    priority: Option<crate::multi_launch_options::LaunchPriority>, services: &MultiServices,
    notify: Option<&mut dyn FnMut(UpdateStage)>,
) -> Result<(LaunchResult, crate::multi_launch_phases::LaunchPhases), String> {
    launch_recorded_with_binding(root, id, high_dpi, account_id, batch_token, initial_size, priority, services, notify, None)
}

/// 进程先持久登记再等待检查；`binding_prep` 非空时在同一互斥租约内原子执行绑定档案准备与回滚。
#[allow(clippy::too_many_arguments)]
pub(crate) fn launch_recorded_with_binding(
    root: String,
    id: String,
    high_dpi: Option<bool>,
    account_id: Option<String>,
    batch_token: Option<String>,
    initial_size: Option<crate::multi_launch_size::LaunchSize>,
    priority: Option<crate::multi_launch_options::LaunchPriority>,
    services: &MultiServices,
    notify: Option<&mut dyn FnMut(UpdateStage)>,
    binding_prep: Option<&crate::multi_account_binding::BindingInput>,
) -> Result<(LaunchResult, crate::multi_launch_phases::LaunchPhases), String> {
    let state = &services.launch;
    let requested_week = UpdateWeek::at(SystemTime::now());
    let began = std::time::Instant::now();
    let mut phases = crate::multi_launch_phases::LaunchPhases::default();
    let checkpoint = std::time::Instant::now();
    let id = normalize_id(&id)?;
    let account_id = account_id.as_deref().map(normalize_id).transpose()?;
    let batch_token = batch_token.as_deref().map(normalize_id).transpose()?;
    if let Some(size) = initial_size {
        size.validate()?;
    }
    state.ensure_recovered()?;
    let starting = state.1.lock().map_err(|_| "启动队列不可用。")?;
    {
        let mut processes = state.0.lock().map_err(|_| "启动状态不可用。")?;
        if let Some(process) = processes.get_mut(&id)
            && process.running()?
        {
            return Err("该窗口已在运行。".into());
        }
    }
    let registry_root = store::root(&services.paths);
    let registry_lock = store::lock(&registry_root)?;
    let mut file = store::load(&registry_root)?;
    let records = store::live(std::mem::take(&mut file.processes))?;
    if file
        .update_window
        .as_deref()
        .is_some_and(|window| records.contains_key(window))
    {
        return Err("首窗仍在检查或更新游戏。请等待完成，或关闭首窗后重新启动多开。".into());
    }
    if records.contains_key(&id) {
        return Err("该窗口已在运行，请重启崽记恢复关联。".into());
    }
    phases.registry_read_ms = checkpoint.elapsed().as_secs_f64() * 1000.0;
    let checkpoint = std::time::Instant::now();
    let (game_root, settings, update_week) = if let Some(token) = &batch_token {
        batch::prepared(state, token, &root, &id, SystemTime::now())?
    } else {
        let game_root = check_root(Path::new(&root))?;
        repair_existing(&game_root)?;
        let settings = crate::multi_game_settings::load(&services.paths)?;
        (
            game_root,
            settings,
            requested_week.filter(|week| Some(*week) == UpdateWeek::at(SystemTime::now())),
        )
    };
    let pending_engine_patch = preflight_engine_patch(&game_root)?;
    let check_week = update_week.filter(|week| {
        notify.is_some() && (pending_engine_patch || file.needs_update_check(&game_root, *week))
    });
    let check_update = notify.is_some() && (check_week.is_some() || pending_engine_patch);
    phases.prepare_ms = checkpoint.elapsed().as_secs_f64() * 1000.0;
    let checkpoint = std::time::Instant::now();
    let (child, watch, acct_rollback) = if let Some(ref acct_id) = account_id {
        let (child, account_phases, watch, prev_acct) =
            crate::multi_account_launch::launch_recorded(
                &game_root,
                &id,
                acct_id,
                high_dpi.unwrap_or(true),
                services,
                &settings,
                initial_size,
                priority.unwrap_or_default(),
                check_update,
                binding_prep,
            )?;
        phases.account = Some(account_phases);
        (child, watch, Some(prev_acct))
    } else {
        let instance = prepare_instance(&game_root, &id, &settings)?;
        crate::multi_launch_size::apply(&instance, initial_size)?;
        let watch = check_update
            .then(|| UpdateWatch::capture(&game_root, &instance))
            .transpose()?;
        let binary = super::resolve_game_binary(&instance)
            .ok_or("实例目录缺少游戏主程序（bin/onmyoji.exe 或 bin/onmyoji_future.exe）。")?;
        let mut command = Command::new(binary);
        command.current_dir(&instance);
        apply_dpi(&mut command, high_dpi.unwrap_or(true));
        crate::multi_process_marker::inject(
            &mut command,
            &services.paths.app_data_dir,
            &id,
            None,
            crate::multi_process_marker::LaunchMode::Standard,
        );
        let child = crate::multi_launch_detach::spawn_detached_game(
            &mut command,
            priority.unwrap_or_default(),
        )
        .map_err(|error| format!("启动失败：{error}"))?;
        (child, watch, None)
    };
    phases.instance_spawn_ms = checkpoint.elapsed().as_secs_f64() * 1000.0;
    let pid = child.id();
    let (identity, other_managed_pids) = match update_sync::register_spawned_process(
        child,
        &id,
        check_update,
        records,
        &mut file,
        &registry_root,
        services,
        &mut phases,
    ) {
        Ok(registered) => registered,
        Err(error) => {
            if let Some(rollback) = acct_rollback {
                crate::multi_account_launch::rollback_accounts_snapshot(services, rollback);
            }
            return Err(error);
        }
    };
    phases.total_ms = began.elapsed().as_secs_f64() * 1000.0;
    drop(registry_lock);
    drop(starting);
    if let (Some(watch), Some(notify)) = (watch, notify)
        && let Some(updated_result) = update_sync::finalize_update_watch(
            watch,
            &identity,
            &other_managed_pids,
            &id,
            account_id.as_deref(),
            batch_token.as_deref(),
            &registry_root,
            &game_root,
            check_week,
            services,
            notify,
        )?
    {
        return Ok((updated_result, phases));
    }
    Ok((LaunchResult::Started(pid), phases))
}
