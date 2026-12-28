//! 多开启动、批量创建、批次准备与网络探测 Tauri IPC 薄包装命令。

use super::host::{MultiHost, services_from};
use crate::window_acl::{check_main_window_label, require_main_window};
use std::time::{Instant, SystemTime};
use tauri::{AppHandle, State, Webview, WebviewWindow, ipc::JavaScriptChannelId};
use zaiji_multi_launch::{
    game::multi_game_update::UpdateStage,
    launch::{
        multi_creation_command,
        multi_creation_protocol::{CreationInput, CreationProgress, CreationReport},
        multi_launch::{self, LaunchResult, batch},
        multi_launch_options::LaunchPriority,
        multi_launch_prefetch::PrefetchReport,
        multi_launch_size::LaunchSize,
        multi_network_probe::{self, NetworkProbeItem},
    },
};

/// 启动单个游戏实例，可选转发首窗更新阶段事件。
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub(crate) async fn launch_instance(
    root: String,
    id: String,
    high_dpi: Option<bool>,
    account_id: Option<String>,
    batch_token: Option<String>,
    initial_size: Option<LaunchSize>,
    priority: Option<LaunchPriority>,
    on_event: Option<JavaScriptChannelId>,
    webview: Webview,
    app: AppHandle,
) -> Result<LaunchResult, String> {
    check_main_window_label(webview.label())?;
    let services = services_from(&app)?;
    let channel = on_event.map(|cid| cid.channel_on::<_, UpdateStage>(webview));
    tauri::async_runtime::spawn_blocking(move || {
        let mut notify = |stage| {
            if let Some(channel) = &channel {
                let _ = channel.send(stage);
            }
        };
        multi_launch::launch_recorded(
            root,
            id,
            high_dpi,
            account_id,
            batch_token,
            initial_size,
            priority,
            &services,
            Some(&mut notify),
        )
        .map(|(result, _)| result)
    })
    .await
    .map_err(|error| error.to_string())?
}

/// 单次原生命令连续创建本批窗口并转发进度通道。
#[tauri::command]
pub(crate) async fn create_batch_instances(
    input: CreationInput,
    on_event: Option<JavaScriptChannelId>,
    webview: Webview,
    app: AppHandle,
) -> Result<CreationReport, String> {
    check_main_window_label(webview.label())?;
    multi_creation_command::validate(&input)?;
    let services = services_from(&app)?;
    let received = Instant::now();
    let channel = on_event.map(|cid| cid.channel_on::<_, CreationProgress>(webview));
    tauri::async_runtime::spawn_blocking(move || {
        multi_creation_command::create_batch_instances(input, &services, received, move |value| {
            if let Some(channel) = &channel {
                let _ = channel.send(value);
            }
        })
    })
    .await
    .map_err(|error| error.to_string())?
}

/// 取消指定批次令牌尚未开始的窗口创建。
#[tauri::command]
pub(crate) fn cancel_batch_creation(
    window: WebviewWindow,
    token: String,
    app: AppHandle,
) -> Result<bool, String> {
    require_main_window(&window)?;
    let services = services_from(&app)?;
    multi_creation_command::cancel_batch_creation(token, &services.creation)
}

/// 准备单次批量启动共享的安装校验、资源修复与公共设置快照。
#[tauri::command]
pub(crate) async fn begin_launch_batch(
    window: WebviewWindow,
    root: String,
    ids: Vec<String>,
    token: String,
    app: AppHandle,
    concurrency: Option<usize>,
    prefetch_mib: Option<u32>,
) -> Result<bool, String> {
    require_main_window(&window)?;
    let requested_at = SystemTime::now();
    let services = services_from(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        batch::begin_launch_batch(
            root,
            ids,
            token,
            &services,
            concurrency,
            prefetch_mib,
            requested_at,
        )
    })
    .await
    .map_err(|error| error.to_string())?
}

/// 释放批次准备快照并在后台应用暂缓的窗口缩放样式。
#[tauri::command]
pub(crate) fn end_launch_batch(
    window: WebviewWindow,
    token: String,
    app: AppHandle,
) -> Result<(), String> {
    require_main_window(&window)?;
    let services = services_from(&app)?;
    batch::end_launch_batch(token, &services)
}

/// 读取当前批次的预读诊断报告（仅允许主工作台窗口调用）。
#[tauri::command]
pub(crate) fn launch_batch_diagnostics(
    window: WebviewWindow,
    token: String,
    state: State<'_, MultiHost>,
) -> Result<PrefetchReport, String> {
    require_main_window(&window)?;
    batch::launch_batch_diagnostics(token, &state.services()?.launch)
}

/// 校验用户选择的游戏根目录是否包含 `Launch.exe` 与 `bin/onmyoji.exe`（仅允许主工作台窗口调用）。
#[tauri::command]
pub(crate) fn validate_game_root(window: WebviewWindow, root: String) -> Result<(), String> {
    require_main_window(&window)?;
    multi_launch::validate_game_root(root)
}

/// 异步强制结束已核实的托管游戏进程（移出主 UI 线程防阻塞）。
#[tauri::command]
pub(crate) async fn force_close_instance(
    window: WebviewWindow,
    id: String,
    app: AppHandle,
) -> Result<(), String> {
    require_main_window(&window)?;
    let services = services_from(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        multi_launch::force_close_instance(id, &services.launch)
    })
    .await
    .map_err(|error| error.to_string())?
}

/// 并行探测网易相关域名连通性（仅允许主工作台窗口调用）。
#[tauri::command]
pub(crate) async fn probe_netease_network(
    window: WebviewWindow,
) -> Result<Vec<NetworkProbeItem>, String> {
    require_main_window(&window)?;
    tauri::async_runtime::spawn_blocking(multi_network_probe::probe_netease_network)
        .await
        .map_err(|error| error.to_string())?
}
