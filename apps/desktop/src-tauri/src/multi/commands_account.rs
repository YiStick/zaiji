//! 账号档案增删、扫码绑定启动与主动角色身份核对 Tauri IPC 薄包装命令。

use super::{host::services_from, read_sync_bridge::player_identity_from_live};
use crate::window_acl::require_main_window;
use tauri::{AppHandle, WebviewWindow};
use zaiji_multi_launch::account::{
    multi_account_binding::{self, BindingInput, BindingStarted},
    multi_account_commands, multi_account_identity,
    multi_account_store::AccountRole,
};

/// 新建或修改账号档案备注（运行中禁止修改）。
#[tauri::command]
pub(crate) fn save_multi_account(
    window: WebviewWindow,
    id: String,
    label: String,
    app: AppHandle,
) -> Result<(), String> {
    require_main_window(&window)?;
    let services = services_from(&app)?;
    multi_account_commands::save_multi_account(id, label, &services)
}

/// 移除账号档案记录，保留游戏保存的登录缓存目录。
#[tauri::command]
pub(crate) fn remove_multi_account(
    window: WebviewWindow,
    id: String,
    app: AppHandle,
) -> Result<(), String> {
    require_main_window(&window)?;
    let services = services_from(&app)?;
    multi_account_commands::remove_multi_account(id, &services)
}

/// 主动读取目标绑定窗口的实时角色并提交身份核对（桥接宿主 `live_reader` 异步读取）。
#[tauri::command]
pub(crate) async fn identify_multi_account(
    window: WebviewWindow,
    id: String,
    account_id: String,
    app: AppHandle,
) -> Result<AccountRole, String> {
    require_main_window(&window)?;
    let services = services_from(&app)?;
    let target = multi_account_identity::prepare_identify_target(&id, &account_id, &services)?;
    let live_player = crate::live_reader::read_live_player_for_pid(target.pid, None).await?;
    let identity = player_identity_from_live(&live_player);
    multi_account_identity::commit_identified_role(&target, &identity, &services)
}

/// 启动专用扫码绑定窗口并开启后台身份监听。
#[tauri::command]
pub(crate) async fn begin_multi_account_binding(
    window: WebviewWindow,
    input: BindingInput,
    app: AppHandle,
) -> Result<BindingStarted, String> {
    require_main_window(&window)?;
    let services = services_from(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        multi_account_binding::begin_multi_account_binding(input, &services)
    })
    .await
    .map_err(|error| error.to_string())?
}
