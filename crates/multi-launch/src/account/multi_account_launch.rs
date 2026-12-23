// 使用独立账号目录启动游戏并持久化进程占用，常规多开不经过本模块。
use crate::{
    multi_account_environment::configure,
    multi_account_process, multi_account_store as store,
    multi_game_update::UpdateWatch,
    multi_instance::prepare_at,
    multi_launch::{apply_dpi, validate_id},
    runtime::MultiServices,
};
use std::{
    path::Path,
    process::{Child, Command},
};

// 同一档案在客户端重启后仍须通过进程身份校验，不能并行复用登录缓存。
// 参数保留账号隔离与初始客户区的独立语义，绑定流程传 None。
// 参数与单窗账号入口一致，计时阶段不跨窗口复用可变占用信息。
#[allow(clippy::too_many_arguments)]
pub(crate) fn launch_recorded(
    root: &Path,
    window_id: &str,
    account_id: &str,
    high_dpi: bool,
    services: &MultiServices,
    // 公共游戏初值，仅补充当前账号尚未保存的选项。
    settings: &crate::multi_game_settings::GameSettings,
    initial_size: Option<crate::multi_launch_size::LaunchSize>,
    priority: crate::multi_launch_options::LaunchPriority,
    // 只有本轮首个普通启动的窗口采集更新日志，专用扫码窗口直接启动。
    check_update: bool,
) -> Result<
    (
        Child,
        crate::multi_launch_phases::AccountPhases,
        Option<UpdateWatch>,
    ),
    String,
> {
    // phases记录本窗已完成阶段，checkpoint使用单调时钟并在各阶段边界重建。
    let mut phases = crate::multi_launch_phases::AccountPhases::default();
    let checkpoint = std::time::Instant::now();
    validate_id(account_id)?;
    let _guard = services
        .account
        .0
        .lock()
        .map_err(|_| "账号档案暂不可用。")?;
    let accounts_root = store::root(&services.paths);
    let _file_lock = store::lock(&accounts_root)?;
    let mut file = store::load(&accounts_root)?;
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
    let checkpoint = std::time::Instant::now();
    crate::multi_account_environment::private_directory(&accounts_root)?;
    // 若该账号目录在冷启动时因旧游戏运行被跳过，启动前按需先将其原子迁入，避免新建空白登录目录。
    crate::multi_account_environment::adopt_legacy_account_dir(&accounts_root, account_id)?;
    crate::multi_account_environment::private_directory(&accounts_root.join(account_id))?;
    let profile = accounts_root.join(account_id).join("profile");
    let mut command = Command::new(root.join("bin/onmyoji.exe"));
    // desktop 由父客户端解析系统已重定向的实际桌面，不从隔离 USERPROFILE 拼接。
    configure(
        &mut command,
        &profile,
        services.paths.desktop_dir.as_deref(),
    )?;
    phases.environment_ms = checkpoint.elapsed().as_secs_f64() * 1000.0;
    let checkpoint = std::time::Instant::now();
    let instance = prepare_at(root, &profile.join("game"), settings)?;
    crate::multi_launch_size::apply(&instance, initial_size)?;
    let watch = check_update
        .then(|| UpdateWatch::capture(root, &instance))
        .transpose()?;
    command.current_dir(&instance);
    apply_dpi(&mut command, high_dpi);
    let mode = if file.accounts[index].binding_window_id.as_deref() == Some(window_id) {
        crate::multi_process_marker::LaunchMode::Binding
    } else {
        crate::multi_process_marker::LaunchMode::Account
    };
    crate::multi_process_marker::inject(
        &mut command,
        &services.paths.app_data_dir,
        window_id,
        Some(account_id),
        mode,
    );
    phases.instance_prepare_ms = checkpoint.elapsed().as_secs_f64() * 1000.0;
    let checkpoint = std::time::Instant::now();
    let mut child = crate::multi_launch_detach::spawn_detached_game(&mut command, priority)
        .map_err(|error| format!("账号窗口启动失败：{error}"))?;
    phases.spawn_ms = checkpoint.elapsed().as_secs_f64() * 1000.0;
    let checkpoint = std::time::Instant::now();
    // 保存占用失败时回收本次新进程，避免留下无法记录的账号窗口。
    let commit = (|| {
        file.accounts[index].active = Some(
            multi_account_process::inspect(child.id(), window_id.to_owned())?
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
    Ok((child, phases, watch))
}
