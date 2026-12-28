//! 窗口就绪查询、关闭、批量置前及三项窗口偏好（尺寸锁/纯享/16:9）Tauri IPC 薄包装命令。

use super::host::services_from;
use crate::window_acl::require_main_window;
use tauri::{AppHandle, WebviewWindow};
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

/// 异步查询实例主窗口是否已可见（仅允许主工作台窗口调用，不阻塞主 UI 线程）。
#[tauri::command]
pub(crate) async fn instance_window_ready(
    window: WebviewWindow,
    id: String,
    app: AppHandle,
) -> Result<bool, String> {
    require_main_window(&window)?;
    let services = services_from(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        multi_window::instance_window_ready(id, &services.launch)
    })
    .await
    .map_err(|error| error.to_string())?
}

/// 在工作线程中单段等待目标实例主窗口出现（仅允许主工作台窗口调用）。
#[tauri::command]
pub(crate) async fn wait_instance_window(
    window: WebviewWindow,
    id: String,
    timeout_ms: u32,
    app: AppHandle,
) -> Result<bool, String> {
    require_main_window(&window)?;
    let services = services_from(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        readiness::wait_instance_window(id, timeout_ms, &services.launch)
    })
    .await
    .map_err(|error| error.to_string())?
}

/// 批量读取指定实例的进程状态、主窗口可见性与实时几何快照（仅允许主工作台窗口调用）。
#[tauri::command]
pub(crate) async fn list_instance_readiness(
    window: WebviewWindow,
    ids: Vec<String>,
    app: AppHandle,
) -> Result<Vec<InstanceReadiness>, String> {
    require_main_window(&window)?;
    let services = services_from(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        readiness::list_instance_readiness(ids, &services.launch)
    })
    .await
    .map_err(|error| error.to_string())?
}

/// 在工作线程中向已核实的托管主窗口发送正常关闭请求（WM_CLOSE）。
#[tauri::command]
pub(crate) async fn close_instance(
    window: WebviewWindow,
    id: String,
    app: AppHandle,
) -> Result<(), String> {
    require_main_window(&window)?;
    let services = services_from(&app)?;
    tauri::async_runtime::spawn_blocking(move || multi_window::close_instance(id, &services.launch))
        .await
        .map_err(|error| error.to_string())?
}

/// 批量恢复最小化窗口并将指定实例置前（仅允许主工作台窗口调用）。
#[tauri::command]
pub(crate) async fn bring_instances_to_front(
    window: WebviewWindow,
    app: AppHandle,
    ids: Vec<String>,
) -> Result<BringToFrontResult, String> {
    require_main_window(&window)?;
    let services = services_from(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        multi_window_front::bring_instances_to_front(ids, &services.launch)
    })
    .await
    .map_err(|error| error.to_string())?
}

/// 读取或保存固定窗口尺寸锁偏好并同步至运行中窗口（读写均仅允许主工作台窗口调用）。
#[tauri::command]
pub(crate) async fn configure_window_size_lock(
    window: WebviewWindow,
    locked: Option<bool>,
    app: AppHandle,
) -> Result<SizeLockStatus, String> {
    require_main_window(&window)?;
    let services = services_from(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        size_lock_pref::configure_window_size_lock(locked, &services)
    })
    .await
    .map_err(|error| error.to_string())?
}

/// 读取或保存游戏纯享模式偏好并同步至运行中窗口（读写均仅允许主工作台窗口调用）。
#[tauri::command]
pub(crate) async fn configure_window_pure_mode(
    window: WebviewWindow,
    app: AppHandle,
    enabled: Option<bool>,
) -> Result<bool, String> {
    require_main_window(&window)?;
    let services = services_from(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        multi_window_pure_preference::configure_window_pure_mode(&services, enabled)
    })
    .await
    .map_err(|error| error.to_string())?
}

/// 读取或保存保持 16:9 画面比例偏好并在由关切开时回正非最大化窗口（读写均仅允许主工作台窗口调用）。
#[tauri::command]
pub(crate) async fn configure_window_aspect_16_9(
    window: WebviewWindow,
    app: AppHandle,
    enabled: Option<bool>,
) -> Result<bool, String> {
    require_main_window(&window)?;
    let services = services_from(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        multi_window_aspect_preference::configure_window_aspect_16_9(&services, enabled)
    })
    .await
    .map_err(|error| error.to_string())?
}
