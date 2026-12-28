//! 多开异常恢复摘要、按需确定性进程认领与孤儿账号目录治理 Tauri IPC 薄转发命令。

use super::host::services_from;
use crate::window_acl::require_main_window;
use std::path::PathBuf;
use tauri::{AppHandle, WebviewWindow};
use zaiji_multi_launch::{
    ClaimRequest, ClaimScanReport, ClaimedWindow, OrphanAccountProfile, ReattachResult,
    RecoverySummary,
};

/// 查询冷启动恢复诊断摘要与异常丢失守卫状态（纯只读，仅允许主工作台窗口调用）。
#[tauri::command]
pub(crate) fn get_recovery_summary(
    window: WebviewWindow,
    app: AppHandle,
) -> Result<RecoverySummary, String> {
    require_main_window(&window)?;
    Ok(services_from(&app)?.recovery.summary())
}

/// 按需扫描运行中的游戏进程并执行内核特征确定性归属识别。
#[tauri::command]
pub(crate) async fn scan_claimable_processes(
    window: WebviewWindow,
    known_game_roots: Option<Vec<String>>,
    app: AppHandle,
) -> Result<ClaimScanReport, String> {
    require_main_window(&window)?;
    let services = services_from(&app)?;
    let roots: Vec<PathBuf> = known_game_roots
        .unwrap_or_default()
        .into_iter()
        .map(|raw| raw.trim().to_owned())
        .filter(|raw| !raw.is_empty())
        .map(PathBuf::from)
        .collect();
    tauri::async_runtime::spawn_blocking(move || {
        zaiji_multi_launch::scan_claimable(&services.paths, &roots)
    })
    .await
    .map_err(|error| error.to_string())?
}

/// 按用户显式确认清单接管经核实的运行中游戏进程并持久化归属。
#[tauri::command]
pub(crate) async fn claim_processes(
    window: WebviewWindow,
    requests: Vec<ClaimRequest>,
    app: AppHandle,
) -> Result<Vec<ClaimedWindow>, String> {
    require_main_window(&window)?;
    let services = services_from(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        zaiji_multi_launch::claim_processes(&services, &requests)
    })
    .await
    .map_err(|error| error.to_string())?
}

/// 列出未在正式档案中登记的残存孤儿账号目录只读诊断清单。
#[tauri::command]
pub(crate) async fn list_orphan_accounts(
    window: WebviewWindow,
    app: AppHandle,
) -> Result<Vec<OrphanAccountProfile>, String> {
    require_main_window(&window)?;
    let services = services_from(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        zaiji_multi_launch::list_orphan_accounts(&services)
    })
    .await
    .map_err(|error| error.to_string())?
}

/// 将指定孤儿账号目录确定性重挂回正式档案，并按需修复壳层或接管运行中进程。
#[tauri::command]
pub(crate) async fn reattach_orphan_account(
    window: WebviewWindow,
    account_id: String,
    label: Option<String>,
    game_root: Option<String>,
    window_id: Option<String>,
    app: AppHandle,
) -> Result<ReattachResult, String> {
    require_main_window(&window)?;
    let services = services_from(&app)?;
    let root = game_root
        .map(|raw| raw.trim().to_owned())
        .filter(|raw| !raw.is_empty())
        .map(PathBuf::from);
    tauri::async_runtime::spawn_blocking(move || {
        zaiji_multi_launch::reattach_orphan_account(
            &account_id,
            label,
            root.as_deref(),
            window_id,
            &services,
        )
    })
    .await
    .map_err(|error| error.to_string())?
}

/// 在核实未登记且未运行后，以重解析点零穿透方式安全清理孤儿账号目录。
#[tauri::command]
pub(crate) async fn purge_orphan_account(
    window: WebviewWindow,
    account_id: String,
    app: AppHandle,
) -> Result<(), String> {
    require_main_window(&window)?;
    let services = services_from(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        zaiji_multi_launch::purge_orphan_account(&account_id, &services)
    })
    .await
    .map_err(|error| error.to_string())?
}
