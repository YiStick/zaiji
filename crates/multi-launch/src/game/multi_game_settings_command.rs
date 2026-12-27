// 提供游戏内公共默认设置的纯 Rust 服务入口，并收集运行中实例集合交给同步模块处理。
use crate::{
    multi_account_process, multi_account_store as account_store,
    multi_game_settings::{self, GameSettings},
    multi_launch::check_root,
    multi_process_claim::scan_claimable,
    multi_process_store as process_store,
    runtime::MultiServices,
};
use std::{
    collections::HashSet,
    fs,
    io::ErrorKind,
    path::{Path, PathBuf},
    sync::Mutex,
};

#[path = "multi_game_settings_sync.rs"]
pub mod sync;
pub use sync::GameSettingsSyncResult;

// 串行化公共游戏设置更新，避免并发切换导致旧值覆盖新值或重复写同一实例。
static UPDATE: Mutex<()> = Mutex::new(());

/// 读取当前客户端保存的公共游戏默认设置；文件尚未创建时纯只读无副作用返回默认值。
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
    let _starting = services.launch.1.lock().map_err(|_| "启动队列暂不可用。")?;
    let ordinary_root = resolve_valid_root(root.as_deref());
    sync::configure_with(
        services.paths.game_settings_dir(),
        ordinary_root.as_deref(),
        settings,
        || collect_running_sets(services, ordinary_root.as_deref()),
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

/// 仅当目录节点本身 `NotFound` 时返回 `Ok(false)`（零建目录副作用）；其他元数据错误如实上抛，已存在节点交由锁内校验。
fn state_dir_present(dir: &Path) -> Result<bool, String> {
    match fs::symlink_metadata(dir) {
        Ok(_) => Ok(true),
        Err(err) if err.kind() == ErrorKind::NotFound => Ok(false),
        Err(err) => Err(format!("无法访问状态目录（{}）：{err}", dir.display())),
    }
}

/// 综合恢复状态、持久账本、内存进程表与实时 PEB 扫描收集运行中普通窗口与账号 ID，严防覆写运行中游戏配置。
fn collect_running_sets(
    services: &MultiServices,
    ordinary_root: Option<&Path>,
) -> Result<(HashSet<String>, HashSet<String>), String> {
    services.launch.ensure_recovered()?;
    let mut running_accounts = HashSet::new();
    let mut account_windows = HashSet::new();
    let mut running_ordinary = HashSet::new();
    let persisted_windows = {
        let proc_root = process_store::root(&services.paths);
        if state_dir_present(&proc_root)? {
            let _proc_lock = process_store::lock(&proc_root)?;
            let proc_file = process_store::load(&proc_root)?;
            process_store::live(proc_file.processes)?
        } else {
            Default::default()
        }
    };
    let account_candidates = {
        let _guard = services
            .account
            .0
            .lock()
            .map_err(|_| "账号档案状态暂不可用。")?;
        let accounts_root = account_store::root(&services.paths);
        if state_dir_present(&accounts_root)? {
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
    for wid in persisted_windows.into_keys() {
        let lower = wid.to_ascii_lowercase();
        if !account_windows.contains(&lower) {
            running_ordinary.insert(lower);
        }
    }
    // identities 从 LaunchState 短锁复制，避免跨进程查询期间持有全局进程表锁。
    let identities: Vec<(String, multi_account_process::AccountProcess)> = services
        .launch
        .0
        .lock()
        .map_err(|_| "启动状态不可用。")?
        .iter()
        .map(|(id, process)| (id.to_ascii_lowercase(), process.identity.clone()))
        .collect();
    for (window_id, identity) in identities {
        if !account_windows.contains(&window_id) && multi_account_process::is_running(&identity)? {
            running_ordinary.insert(window_id);
        }
    }
    let known_roots: Vec<PathBuf> = ordinary_root.into_iter().map(Path::to_path_buf).collect();
    let scan = scan_claimable(&services.paths, &known_roots)?;
    if !scan.access_denied_pids.is_empty() || !scan.unverified_pids.is_empty() {
        return Err(
            "检测到无法核实归属的运行中游戏进程，为避免改写运行中游戏配置，请先关闭相关游戏后重试。"
                .into(),
        );
    }
    for acct_id in scan.conflicted_account_ids {
        running_accounts.insert(acct_id.to_ascii_lowercase());
    }
    for wid in scan.conflicted_window_ids {
        running_ordinary.insert(wid.to_ascii_lowercase());
    }
    for item in scan.claimed {
        if let Some(acct_id) = item.account_id {
            running_accounts.insert(acct_id.to_ascii_lowercase());
            if !item.process.window_id.is_empty() {
                let lower_w = item.process.window_id.to_ascii_lowercase();
                running_ordinary.remove(&lower_w);
                account_windows.insert(lower_w);
            }
        } else if !item.process.window_id.is_empty() {
            running_ordinary.insert(item.process.window_id.to_ascii_lowercase());
        }
    }
    Ok((running_ordinary, running_accounts))
}

#[cfg(test)]
#[path = "multi_game_settings_command_tests.rs"]
mod tests;

#[cfg(test)]
#[path = "multi_game_settings_pr07b_tests.rs"]
mod pr07b_tests;
