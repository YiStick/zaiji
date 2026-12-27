// 提供游戏内公共默认设置的纯 Rust 服务入口，并收集运行中实例集合交给同步模块处理。
use crate::{
    multi_account_process, multi_account_store as account_store,
    multi_game_settings::{self, GameSettings},
    multi_launch::check_root,
    runtime::MultiServices,
};
use std::{
    collections::HashSet,
    path::{Path, PathBuf},
    sync::Mutex,
};

#[path = "multi_game_settings_sync.rs"]
pub mod sync;
pub use sync::GameSettingsSyncResult;

// 串行化公共游戏设置更新，避免并发切换导致旧值覆盖新值或重复写同一实例。
static UPDATE: Mutex<()> = Mutex::new(());

/// 读取当前客户端保存的公共游戏默认设置；首次调用会自动落盘默认文件。
pub fn get_game_settings(services: &MultiServices) -> Result<GameSettings, String> {
    let _guard = UPDATE.lock().map_err(|_| "游戏默认设置暂不可用。")?;
    multi_game_settings::load(&services.paths)
}

/// 保存新的公共游戏默认设置，并把本次显式变更的字段同步至已存在的未运行实例。
/// settings 为目标公共偏好，root 为可选游戏根目录（有效时额外扫描普通多开实例）。
pub fn configure_game_settings(
    services: &MultiServices,
    settings: GameSettings,
    root: Option<String>,
) -> Result<GameSettingsSyncResult, String> {
    let _guard = UPDATE.lock().map_err(|_| "游戏默认设置暂不可用。")?;
    let ordinary_root = resolve_valid_root(root.as_deref());
    sync::configure_with(
        services.paths.game_settings_dir(),
        ordinary_root.as_deref(),
        settings,
        || collect_running_sets(services),
        |next| multi_game_settings::save(&services.paths, next),
    )
}

/// 仅在前端提供了有效游戏根目录时返回规范化路径，未配置或临时失效时不阻断保存公共偏好。
fn resolve_valid_root(raw: Option<&str>) -> Option<PathBuf> {
    let text = raw?.trim();
    if text.is_empty() {
        return None;
    }
    check_root(Path::new(text)).ok()
}

/// 收集当前正在运行的普通窗口标识与绑定账号标识，避免写入运行中游戏正在占用的配置。
fn collect_running_sets(
    services: &MultiServices,
) -> Result<(HashSet<String>, HashSet<String>), String> {
    let mut running_accounts = HashSet::new();
    let mut account_windows = HashSet::new();
    let account_candidates = {
        let _guard = services
            .account
            .0
            .lock()
            .map_err(|_| "账号档案状态暂不可用。")?;
        let accounts_root = account_store::root(&services.paths);
        if accounts_root.join("accounts.json").exists() {
            let _file_lock = account_store::lock(&accounts_root)?;
            let file = account_store::load(&accounts_root)?;
            file.accounts
                .into_iter()
                .filter_map(|record| record.active.map(|active| (record.id, active)))
                .collect::<Vec<_>>()
        } else {
            Vec::new()
        }
    };
    for (account_id, active) in account_candidates {
        if multi_account_process::is_running(&active)? {
            running_accounts.insert(account_id.to_ascii_lowercase());
            account_windows.insert(active.window_id.to_ascii_lowercase());
        }
    }
    // identities 从 LaunchState 短锁复制，避免跨进程查询期间持有全局进程表锁。
    let _ = services.launch.ensure_recovered();
    let identities: Vec<(String, multi_account_process::AccountProcess)> = services
        .launch
        .0
        .lock()
        .map_err(|_| "启动状态不可用。")?
        .iter()
        .map(|(id, process)| (id.to_ascii_lowercase(), process.identity.clone()))
        .collect();
    // running_ordinary 排除由绑定账号占用的窗口 ID，防止同一运行窗被重复计数。
    let mut running_ordinary = HashSet::new();
    for (window_id, identity) in identities {
        if !account_windows.contains(&window_id) && multi_account_process::is_running(&identity)? {
            running_ordinary.insert(window_id);
        }
    }
    Ok((running_ordinary, running_accounts))
}

#[cfg(test)]
#[path = "multi_game_settings_command_tests.rs"]
mod tests;
