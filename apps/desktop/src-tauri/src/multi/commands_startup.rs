//! 启动期单窗初始化与就绪窗口批量收尾排列 Tauri IPC 薄包装命令。

use super::host::services_from;
use crate::window_acl::{check_main_window_label, require_main_window};
use std::time::Instant;
use tauri::{AppHandle, Webview, WebviewWindow, ipc::JavaScriptChannelId};
use zaiji_multi_launch::startup::{
    multi_startup_layout::{self, StartupLayoutInput, StartupLayoutReport},
    multi_startup_task::{self, StartupInput, StartupOutcome, StartupProgress},
};

/// 等待新建窗口可见、获取初始化并发许可并完成提前定位与精确尺寸确认。
#[tauri::command]
pub(crate) async fn initialize_instance(
    input: StartupInput,
    on_event: Option<JavaScriptChannelId>,
    webview: Webview,
    app: AppHandle,
) -> Result<StartupOutcome, String> {
    check_main_window_label(webview.label())?;
    multi_startup_task::validate(&input)?;
    let services = services_from(&app)?;
    let received = Instant::now();
    let channel = on_event.map(|cid| cid.channel_on::<_, StartupProgress>(webview));
    tauri::async_runtime::spawn_blocking(move || {
        multi_startup_task::initialize_instance(input, &services, received, move |progress| {
            if let Some(channel) = &channel {
                let _ = channel.send(progress);
            }
        })
    })
    .await
    .map_err(|error| error.to_string())?
}

/// 批量找窗、规划并精确排列本次选中的就绪窗口，返回最终实测几何与耗时诊断。
#[tauri::command]
pub(crate) async fn arrange_ready_instances(
    window: WebviewWindow,
    input: StartupLayoutInput,
    app: AppHandle,
) -> Result<StartupLayoutReport, String> {
    require_main_window(&window)?;
    input.validate()?;
    let services = services_from(&app)?;
    let received = Instant::now();
    tauri::async_runtime::spawn_blocking(move || {
        multi_startup_layout::arrange_ready_instances(input, &services, received)
    })
    .await
    .map_err(|error| error.to_string())?
}
