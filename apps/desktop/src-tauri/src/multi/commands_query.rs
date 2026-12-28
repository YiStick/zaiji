//! 进程、窗口几何、标题、账号档案列表与启动负载查询 Tauri IPC 薄包装命令。

use super::host::services_from;
use crate::window_acl::{require_main_or_pet_window, require_main_window};
use tauri::{AppHandle, WebviewWindow};
use zaiji_multi_launch::{
    account::{multi_account_commands, multi_account_store::AccountView},
    launch::multi_launch::{self, InstanceStatus},
    startup::multi_startup_workload,
    window::{
        multi_window,
        multi_window_bounds::{self, InstanceGeometry},
    },
};

/// 查询单个实例实时进程状态（允许主工作台与桌崽右键多开菜单探测调用）。
#[tauri::command]
pub(crate) async fn instance_status(
    caller: WebviewWindow,
    id: String,
    app: AppHandle,
) -> Result<InstanceStatus, String> {
    require_main_or_pet_window(&caller)?;
    let services = services_from(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        multi_launch::instance_status(id, &services.launch)
    })
    .await
    .map_err(|error| error.to_string())?
}

/// 为已核实托管的游戏主窗口设置标题。
#[tauri::command]
pub(crate) async fn set_instance_title(
    window: WebviewWindow,
    id: String,
    title: String,
    app: AppHandle,
) -> Result<bool, String> {
    require_main_window(&window)?;
    let services = services_from(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        multi_window::set_instance_title(id, title, &services.launch)
    })
    .await
    .map_err(|error| error.to_string())?
}

/// 列出账号档案与经核实的实时运行占用状态（仅允许主工作台窗口调用）。
#[tauri::command]
pub(crate) async fn list_multi_accounts(
    window: WebviewWindow,
    app: AppHandle,
) -> Result<Vec<AccountView>, String> {
    require_main_window(&window)?;
    let services = services_from(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        multi_account_commands::list_multi_accounts(&services)
    })
    .await
    .map_err(|error| error.to_string())?
}

/// 批量读取指定托管窗口的实时物理像素几何（仅允许主工作台窗口调用）。
#[tauri::command]
pub(crate) async fn list_instance_geometries(
    window: WebviewWindow,
    ids: Vec<String>,
    app: AppHandle,
) -> Result<Vec<InstanceGeometry>, String> {
    require_main_window(&window)?;
    let services = services_from(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        multi_window_bounds::list_instance_geometries(ids, &services.launch)
    })
    .await
    .map_err(|error| error.to_string())?
}

/// 返回客户端当前是否正处于多开启动工作预算忙碌态。
#[tauri::command]
pub(crate) fn get_launch_workload() -> bool {
    multi_startup_workload::get_launch_workload()
}
