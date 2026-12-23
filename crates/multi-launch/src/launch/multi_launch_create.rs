// 单窗与批量共用身份登记，首窗更新确认之前通过持久记录阻塞其他启动。
use super::{apply_dpi, batch, check_root, validate_id};
use crate::{
    multi_account_process,
    multi_game_update::{
        UpdateOutcome, UpdateStage, UpdateWatch, UpdateWeek, close_updated, preflight_engine_patch,
    },
    multi_instance::prepare_instance,
    multi_managed_process::ManagedProcess,
    multi_process_store as store,
    multi_resource_repair::repair_existing,
    runtime::MultiServices,
};
use serde::Serialize;
use std::{path::Path, process::Command, time::SystemTime};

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
/// 进程先持久登记再等待检查；登记失败只回收本次未登记进程。
#[allow(clippy::too_many_arguments)]
pub fn launch_recorded(
    root: String,
    id: String,
    high_dpi: Option<bool>,
    account_id: Option<String>,
    batch_token: Option<String>,
    initial_size: Option<crate::multi_launch_size::LaunchSize>,
    priority: Option<crate::multi_launch_options::LaunchPriority>,
    services: &MultiServices,
    notify: Option<&mut dyn FnMut(UpdateStage)>,
) -> Result<(LaunchResult, crate::multi_launch_phases::LaunchPhases), String> {
    let state = &services.launch;
    // requested_week 在等待启动锁和准备文件前记录，07:00 前发起的单窗按常规启动。
    let requested_week = UpdateWeek::at(SystemTime::now());
    let began = std::time::Instant::now();
    // phases记录本窗已完成阶段，checkpoint使用单调时钟并在各阶段边界重建。
    let mut phases = crate::multi_launch_phases::LaunchPhases::default();
    let checkpoint = std::time::Instant::now();
    validate_id(&id)?;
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
    // 保留同一记录中的周更完成标记，进程列表在登记新进程时统一替换。
    let mut file = store::load(&registry_root)?;
    let mut records = store::live(std::mem::take(&mut file.processes))?;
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
    // game_root、settings 仅在显式批次内复用；单窗仍即时准备，实例已有设置继续优先。
    phases.registry_read_ms = checkpoint.elapsed().as_secs_f64() * 1000.0;
    let checkpoint = std::time::Instant::now();
    // update_week 同时核对发起和准备创建的时刻，批次沿用发起时记录的周更编号。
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
    // 启动器正在拷贝 bin_patch 或存在未应用引擎补丁时，阻止并发多开避免拷贝冲突。
    let pending_engine_patch = preflight_engine_patch(&game_root)?;
    // 检查决定与进程登记使用同一文件锁，单窗和新批次读取相同的本周标志。
    let check_week = update_week.filter(|week| {
        notify.is_some() && (pending_engine_patch || file.needs_update_check(&game_root, *week))
    });
    let check_update = notify.is_some() && (check_week.is_some() || pending_engine_patch);
    phases.prepare_ms = checkpoint.elapsed().as_secs_f64() * 1000.0;
    let checkpoint = std::time::Instant::now();
    let (mut child, watch) = if let Some(account_id) = account_id {
        let (child, account_phases, watch) = crate::multi_account_launch::launch_recorded(
            &game_root,
            &id,
            &account_id,
            high_dpi.unwrap_or(true),
            services,
            &settings,
            initial_size,
            priority.unwrap_or_default(),
            check_update,
        )?;
        phases.account = Some(account_phases);
        (child, watch)
    } else {
        let instance = prepare_instance(&game_root, &id, &settings)?;
        crate::multi_launch_size::apply(&instance, initial_size)?;
        let watch = check_update
            .then(|| UpdateWatch::capture(&game_root, &instance))
            .transpose()?;
        let mut command = Command::new(instance.join("bin/onmyoji.exe"));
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
        (child, watch)
    };
    phases.instance_spawn_ms = checkpoint.elapsed().as_secs_f64() * 1000.0;
    let pid = child.id();
    // 先保存系统身份；写入失败只回收本次新进程，不留下无法恢复的游戏。
    let commit = (|| {
        let checkpoint = std::time::Instant::now();
        let identity =
            multi_account_process::inspect(pid, id.clone())?.ok_or("游戏启动后已退出。")?;
        phases.identity_ms = checkpoint.elapsed().as_secs_f64() * 1000.0;
        let checkpoint = std::time::Instant::now();
        records.insert(id.clone(), identity.clone());
        file.processes = records.into_values().collect();
        file.update_window = check_update.then(|| id.clone());
        store::save(&registry_root, &file)?;
        let _ = crate::storage::config_snapshot::capture_from_storage(&services.paths);
        phases.registry_write_ms = checkpoint.elapsed().as_secs_f64() * 1000.0;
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
    match state.0.lock() {
        Ok(mut processes) => {
            processes.insert(
                id,
                ManagedProcess {
                    child: Some(child),
                    identity: identity.clone(),
                    recovered: false,
                },
            );
        }
        Err(_) => {
            let _ = child.kill();
            let _ = child.wait();
            return Err("无法登记启动进程，已回收本次窗口。".into());
        }
    }
    phases.total_ms = began.elapsed().as_secs_f64() * 1000.0;
    // 等待可能持续到补丁应用结束。这里释放两个启动锁，其他调用读取持久标记后快速返回。
    drop(registry_lock);
    drop(starting);
    if let (Some(mut watch), Some(notify)) = (watch, notify) {
        // 先保存确认结果；若引擎自重启，关闭与阻塞标记一并切换到新进程。
        let completed = watch.wait(&identity, notify)?;
        store::record_update_check(
            &registry_root,
            &identity,
            &completed.process,
            &game_root,
            check_week,
            completed.outcome,
        )?;
        if completed.outcome == UpdateOutcome::Updated {
            notify(UpdateStage::Closing);
            close_updated(&completed.process)
                .map_err(|error| format!("游戏已更新，请关闭首窗后重新启动多开。{error}"))?;
            if let Some(token) = &batch_token {
                batch::release(state, token)?;
            }
            return Ok((
                LaunchResult::Updated {
                    restart_required: true,
                },
                phases,
            ));
        }
    }
    Ok((LaunchResult::Started(pid), phases))
}
