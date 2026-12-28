// 使用独立账号目录启动游戏并持久化进程占用，支持同锁原子绑定准备与异常精确回滚。
use crate::{
    multi_account_binding::{self, BindingInput},
    multi_account_environment::configure,
    multi_account_process, multi_account_store as store,
    multi_game_update::UpdateWatch,
    multi_instance::prepare_at,
    multi_launch::{apply_dpi, normalize_id},
    runtime::MultiServices,
    storage::{json_store::write_atomic_synced, safe_remove::safe_remove_tree},
};
use std::{
    fs,
    path::Path,
    process::{Child, Command},
};

/// 账号窗口登记失败时的原子回滚上下文：包含启动前 `accounts.json` 原始字节与本次新建的账号隔离目录标识。
pub(crate) struct AccountRollback {
    pub(crate) previous_bytes: Option<Vec<u8>>,
    pub(crate) newly_created_account_id: Option<String>,
}

/// 当后续 `processes.json` 登记失败时，在启动队列锁保护下精确回滚 `accounts.json` 并回收本次新建的空隔离目录。
pub(crate) fn rollback_accounts_snapshot(services: &MultiServices, rollback: AccountRollback) {
    let Ok(_guard) = services.account.0.lock() else {
        return;
    };
    let accounts_root = store::root(&services.paths);
    let Ok(_file_lock) = store::lock(&accounts_root) else {
        return;
    };
    let primary = accounts_root.join("accounts.json");
    match rollback.previous_bytes {
        Some(bytes) => {
            let _ = write_atomic_synced(&primary, &bytes, "回滚账号绑定启动记录");
        }
        None => {
            let _ = fs::remove_file(&primary);
        }
    }
    crate::multi_account_cache::invalidate(&accounts_root);
    if let Some(new_id) = rollback.newly_created_account_id {
        let dir = accounts_root.join(&new_id);
        if fs::symlink_metadata(&dir).is_ok() {
            let _ = safe_remove_tree(&dir, &accounts_root);
        }
    }
}

/// 独立账号窗口拉起成功后的返回元组：子进程句柄、各阶段耗时、可选更新监控与失败回滚上下文。
pub(crate) type AccountLaunchOutcome = (
    Child,
    crate::multi_launch_phases::AccountPhases,
    Option<UpdateWatch>,
    AccountRollback,
);

// 同一档案在客户端重启后仍须通过进程身份校验；`binding_prep` 非空时在同一把账号锁内完成绑定准备与拉起。
#[allow(clippy::too_many_arguments)]
pub(crate) fn launch_recorded(
    root: &Path,
    window_id: &str,
    account_id: &str,
    high_dpi: bool,
    services: &MultiServices,
    settings: &crate::multi_game_settings::GameSettings,
    initial_size: Option<crate::multi_launch_size::LaunchSize>,
    priority: crate::multi_launch_options::LaunchPriority,
    check_update: bool,
    binding_prep: Option<&BindingInput>,
) -> Result<AccountLaunchOutcome, String> {
    let mut phases = crate::multi_launch_phases::AccountPhases::default();
    let checkpoint = std::time::Instant::now();
    let window_id = normalize_id(window_id)?;
    let account_id = normalize_id(account_id)?;
    let _guard = services
        .account
        .0
        .lock()
        .map_err(|_| "账号档案暂不可用。")?;
    let accounts_root = store::root(&services.paths);
    let _file_lock = store::lock(&accounts_root)?;
    let prev_bytes = fs::read(accounts_root.join("accounts.json")).ok();
    let mut file = store::load(&accounts_root)?;
    if let Some(bind_input) = binding_prep {
        multi_account_binding::prepare(&mut file, bind_input)?;
    }
    let index = file
        .accounts
        .iter()
        .position(|account| account.id == account_id)
        .ok_or("绑定的账号档案不存在，请重新选择。")?;
    if store::view(&file.accounts[index])?.running {
        return Err("该账号已有游戏进程运行，请先关闭对应窗口。".into());
    }
    if file.accounts[index].role.is_none()
        && file.accounts[index]
            .binding_window_id
            .as_deref()
            .is_some_and(|binding| binding != window_id)
    {
        return Err("该档案尚未完成扫码绑定，请先在绑定窗口进入庭院并完成核对。".into());
    }
    phases.account_check_ms = checkpoint.elapsed().as_secs_f64() * 1000.0;
    let account_root_dir = accounts_root.join(&account_id);
    let had_account_dir = fs::symlink_metadata(&account_root_dir).is_ok()
        || crate::multi_account_environment::legacy_account_dir(&accounts_root, &account_id)
            .is_some_and(|legacy| fs::symlink_metadata(legacy).is_ok());
    let cleanup_new_dir = || {
        if !had_account_dir && fs::symlink_metadata(&account_root_dir).is_ok() {
            let _ = safe_remove_tree(&account_root_dir, &accounts_root);
        }
    };
    let run_result = (|| -> Result<(Child, Option<UpdateWatch>), String> {
        let checkpoint = std::time::Instant::now();
        crate::multi_account_environment::private_directory(&accounts_root)?;
        crate::multi_account_environment::adopt_legacy_account_dir(&accounts_root, &account_id)?;
        let account_dir = crate::storage::reparse_guard::ensure_plain_subdir_chain(
            &accounts_root,
            &[&account_id, "profile", "game"],
        )?;
        let profile = account_root_dir.join("profile");
        let binary = crate::multi_launch::resolve_game_binary(root)
            .ok_or("游戏目录缺少主程序（bin/onmyoji.exe 或 bin/onmyoji_future.exe）。")?;
        let mut command = Command::new(binary);
        configure(
            &mut command,
            &profile,
            services.paths.desktop_dir.as_deref(),
        )?;
        phases.environment_ms = checkpoint.elapsed().as_secs_f64() * 1000.0;
        let checkpoint = std::time::Instant::now();
        let instance = prepare_at(root, &account_dir, settings)?;
        crate::multi_launch_size::apply(&instance, initial_size)?;
        let watch = check_update
            .then(|| UpdateWatch::capture(root, &instance))
            .transpose()?;
        command.current_dir(&instance);
        apply_dpi(&mut command, high_dpi);
        let mode = if file.accounts[index].binding_window_id.as_deref() == Some(window_id.as_str())
        {
            crate::multi_process_marker::LaunchMode::Binding
        } else {
            crate::multi_process_marker::LaunchMode::Account
        };
        crate::multi_process_marker::inject(
            &mut command,
            &services.paths.app_data_dir,
            &window_id,
            Some(&account_id),
            mode,
        );
        phases.instance_prepare_ms = checkpoint.elapsed().as_secs_f64() * 1000.0;
        let checkpoint = std::time::Instant::now();
        let mut child = crate::multi_launch_detach::spawn_detached_game(&mut command, priority)
            .map_err(|error| format!("账号窗口启动失败：{error}"))?;
        phases.spawn_ms = checkpoint.elapsed().as_secs_f64() * 1000.0;
        let checkpoint = std::time::Instant::now();
        let commit = (|| {
            file.accounts[index].active = Some(
                multi_account_process::inspect(child.id(), window_id.clone())?
                    .ok_or("游戏启动后已退出。")?,
            );
            store::save(&accounts_root, &file)
        })();
        if let Err(error) = commit {
            let _ = child.kill();
            let _ = child.wait();
            return Err(error);
        }
        phases.account_commit_ms = checkpoint.elapsed().as_secs_f64() * 1000.0;
        Ok((child, watch))
    })();
    let (child, watch) = match run_result {
        Ok(ok) => ok,
        Err(error) => {
            cleanup_new_dir();
            return Err(error);
        }
    };
    let rollback = AccountRollback {
        previous_bytes: prev_bytes,
        newly_created_account_id: (!had_account_dir).then_some(account_id),
    };
    Ok((child, phases, watch, rollback))
}
