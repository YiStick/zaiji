//! 窗口就绪查询、关闭、批量置前及三项窗口偏好（尺寸锁/纯享/16:9）Tauri IPC 薄包装命令。

use super::host::{MultiHost, services_from};
use tauri::{AppHandle, State};
use zaiji_multi_launch::window::{
    multi_window::{
        self,
        readiness::{self, InstanceReadiness},
    },
    multi_window_aspect_preference,
    multi_window_front::{self, BringToFrontResult},
    multi_window_pure_preference,
    multi_window_size_lock::preference::{self as size_lock_pref, SizeLockStatus},
};

/// 查询实例主窗口是否已可见。
#[tauri::command]
pub(crate) fn instance_window_ready(
    id: String,
    state: State<'_, MultiHost>,
) -> Result<bool, String> {
    multi_window::instance_window_ready(id, &state.services()?.launch)
}

/// 在工作线程中单段等待目标实例主窗口出现。
#[tauri::command]
pub(crate) async fn wait_instance_window(
    id: String,
    timeout_ms: u32,
    app: AppHandle,
) -> Result<bool, String> {
    let services = services_from(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        readiness::wait_instance_window(id, timeout_ms, &services.launch)
    })
    .await
    .map_err(|error| error.to_string())?
}

/// 批量读取指定实例的进程状态、主窗口可见性与实时几何快照。
#[tauri::command]
pub(crate) async fn list_instance_readiness(
    ids: Vec<String>,
    app: AppHandle,
) -> Result<Vec<InstanceReadiness>, String> {
    let services = services_from(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        readiness::list_instance_readiness(ids, &services.launch)
    })
    .await
    .map_err(|error| error.to_string())?
}

/// 向已核实的托管主窗口发送正常关闭请求（WM_CLOSE）。
#[tauri::command]
pub(crate) fn close_instance(id: String, state: State<'_, MultiHost>) -> Result<(), String> {
    multi_window::close_instance(id, &state.services()?.launch)
}

/// 批量恢复最小化窗口并将指定实例置前。
#[tauri::command]
pub(crate) async fn bring_instances_to_front(
    app: AppHandle,
    ids: Vec<String>,
) -> Result<BringToFrontResult, String> {
    let services = services_from(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        multi_window_front::bring_instances_to_front(ids, &services.launch)
    })
    .await
    .map_err(|error| error.to_string())?
}

/// 读取或保存固定窗口尺寸锁偏好并同步至运行中窗口。
#[tauri::command]
pub(crate) async fn configure_window_size_lock(
    locked: Option<bool>,
    app: AppHandle,
) -> Result<SizeLockStatus, String> {
    let services = services_from(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        size_lock_pref::configure_window_size_lock(locked, &services)
    })
    .await
    .map_err(|error| error.to_string())?
}

/// 读取或保存游戏纯享模式偏好并同步至运行中窗口。
#[tauri::command]
pub(crate) async fn configure_window_pure_mode(
    app: AppHandle,
    enabled: Option<bool>,
) -> Result<bool, String> {
    let services = services_from(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        multi_window_pure_preference::configure_window_pure_mode(&services, enabled)
    })
    .await
    .map_err(|error| error.to_string())?
}

/// 读取或保存保持 16:9 画面比例偏好并在由关切开时回正非最大化窗口。
#[tauri::command]
pub(crate) async fn configure_window_aspect_16_9(
    app: AppHandle,
    enabled: Option<bool>,
) -> Result<bool, String> {
    let services = services_from(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        multi_window_aspect_preference::configure_window_aspect_16_9(&services, enabled)
    })
    .await
    .map_err(|error| error.to_string())?
}
