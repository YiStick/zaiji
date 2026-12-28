//! 显示器工作区枚举、手动排版、单窗缩放与拖拽吸附 Tauri IPC 薄包装命令。

use super::host::services_from;
use crate::window_acl::require_main_window;
use std::collections::HashMap;
use tauri::{AppHandle, WebviewWindow};
use zaiji_multi_launch::{
    layout::{
        multi_drag_layout::MoveOutcome,
        multi_layout::{self, ResizeOutcome, WorkArea},
        multi_layout_engine::WindowFrameHint,
        multi_layout_math::{GridOptions, WindowSize},
        multi_monitors::{self, LayoutMonitor},
    },
    window::multi_window_resize::ResizeTuning,
};

/// 查询主显示器可用工作区物理尺寸（仅允许主工作台窗口调用）。
#[tauri::command]
pub(crate) fn get_layout_work_area(window: WebviewWindow) -> Result<WorkArea, String> {
    require_main_window(&window)?;
    multi_layout::get_layout_work_area()
}

/// 枚举当前全部可用显示器及其工作区、DPI 与估算边框（仅允许主工作台窗口调用）。
#[tauri::command]
pub(crate) fn list_layout_monitors(window: WebviewWindow) -> Result<Vec<LayoutMonitor>, String> {
    require_main_window(&window)?;
    multi_monitors::list_layout_monitors()
}

/// 按给定布局策略与显示器工作区统一排列选中的运行中窗口。
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub(crate) async fn arrange_instances(
    window: WebviewWindow,
    windows: Vec<WindowSize>,
    active_ids: Vec<String>,
    mode: String,
    columns: usize,
    gap: i32,
    margin: i32,
    grid_style: Option<String>,
    align_x: Option<String>,
    align_y: Option<String>,
    keep_aspect: Option<bool>,
    monitor_id: String,
    frame_hints: Option<HashMap<String, WindowFrameHint>>,
    app: AppHandle,
) -> Result<usize, String> {
    require_main_window(&window)?;
    let grid_options = GridOptions::parse(
        grid_style.as_deref(),
        align_x.as_deref(),
        align_y.as_deref(),
        keep_aspect,
    )?;
    let services = services_from(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        multi_layout::arrange_instances_with_grid(
            windows,
            active_ids,
            mode,
            columns,
            gap,
            margin,
            grid_options,
            monitor_id,
            frame_hints,
            &services.launch,
        )
    })
    .await
    .map_err(|error| error.to_string())?
}

/// 按物理像素精确调整单个托管窗口的客户区尺寸。
#[tauri::command]
pub(crate) async fn resize_instance(
    window: WebviewWindow,
    id: String,
    width: i32,
    height: i32,
    starting: Option<bool>,
    tuning: Option<ResizeTuning>,
    app: AppHandle,
) -> Result<Option<ResizeOutcome>, String> {
    require_main_window(&window)?;
    let services = services_from(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        multi_layout::resize_instance(
            id,
            width,
            height,
            starting.unwrap_or(false),
            tuning.unwrap_or_default(),
            &services.launch,
        )
    })
    .await
    .map_err(|error| error.to_string())?
}

/// 手动拖拽移动单个托管窗口并执行同排吸附校正。
#[tauri::command]
pub(crate) async fn move_instance(
    window: WebviewWindow,
    id: String,
    monitor_id: String,
    x: i32,
    y: i32,
    snap_ids: Option<Vec<String>>,
    app: AppHandle,
) -> Result<MoveOutcome, String> {
    require_main_window(&window)?;
    let services = services_from(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        multi_layout::move_instance(id, monitor_id, x, y, snap_ids, &services.launch)
    })
    .await
    .map_err(|error| error.to_string())?
}
