// 排列已核实的原生窗口，先校正一像素客户区偏差，再按实测外框和边框排布。
use crate::multi_layout_math::{
    FrameInsets, GridOptions, WindowSize, positions_for_active_with_grid, validate_layout,
};
use crate::multi_layout_report::{LayoutReport, LayoutTiming};
use std::collections::{HashMap, HashSet};
use std::time::Instant;
use windows_sys::Win32::Foundation::{HWND, RECT};

#[path = "multi_layout_autofit.rs"]
mod autofit;
#[path = "multi_layout_frames.rs"]
mod frames;
#[path = "multi_layout_measure.rs"]
mod measure;
pub use frames::WindowFrameHint;

/// 统一测量、校验全部位置，再移动并检查；成功返回计数、可选最终几何及数值诊断。
/// work 是物理工作区，windows 是客户区配置，handles 是调用者已核实的配置下标和主窗口句柄。
/// mode、columns、gap、margin 是排列方式、列数及物理像素间距；frame_hints 仅补齐未运行占位。
/// fallback_hint是目标屏幕公共装饰兜底，capture_geometry控制是否在最终核验后生成几何回传。
// 参数逐项对应既有排列协议，避免在本轮扩大接口重构范围。
#[allow(clippy::too_many_arguments)]
pub fn arrange(
    work: RECT,
    windows: &mut [WindowSize],
    handles: &[(usize, HWND)],
    mode: &str,
    columns: usize,
    gap: i32,
    margin: i32,
    frame_hints: &HashMap<String, WindowFrameHint>,
    fallback_hint: Option<WindowFrameHint>,
    capture_geometry: bool,
    monitor_id: &str,
) -> Result<LayoutReport, String> {
    arrange_with_movement(
        work,
        windows,
        handles,
        mode,
        columns,
        gap,
        margin,
        frame_hints,
        fallback_hint,
        capture_geometry,
        monitor_id,
        true,
    )
}

/// asynchronous固定本轮提交模式，批量提交之后仍统一核实真实位置。
#[allow(clippy::too_many_arguments)]
pub fn arrange_with_movement(
    work: RECT,
    windows: &mut [WindowSize],
    handles: &[(usize, HWND)],
    mode: &str,
    columns: usize,
    gap: i32,
    margin: i32,
    frame_hints: &HashMap<String, WindowFrameHint>,
    fallback_hint: Option<WindowFrameHint>,
    capture_geometry: bool,
    monitor_id: &str,
    asynchronous: bool,
) -> Result<LayoutReport, String> {
    arrange_with_options(
        work,
        windows,
        handles,
        mode,
        columns,
        gap,
        margin,
        GridOptions::default(),
        frame_hints,
        fallback_hint,
        capture_geometry,
        monitor_id,
        asynchronous,
    )
}

/// 完整排列入口：支持整齐网格三模式与九向对齐，自适应模式下按目标屏真实 DPI 边框自动缩放窗口。
#[allow(clippy::too_many_arguments)]
pub fn arrange_with_options(
    work: RECT,
    windows: &mut [WindowSize],
    handles: &[(usize, HWND)],
    mode: &str,
    columns: usize,
    gap: i32,
    margin: i32,
    grid_options: GridOptions,
    frame_hints: &HashMap<String, WindowFrameHint>,
    fallback_hint: Option<WindowFrameHint>,
    capture_geometry: bool,
    monitor_id: &str,
    asynchronous: bool,
) -> Result<LayoutReport, String> {
    validate_layout(windows.len(), mode, columns, gap, margin)?;
    let phase = Instant::now();
    let mut timing = LayoutTiming::default();
    let _operations = handles
        .iter()
        .map(|(_, hwnd)| crate::multi_window_operation::WindowOperation::claim(*hwnd))
        .collect::<Result<Vec<_>, _>>()?;
    let active: HashSet<_> = handles
        .iter()
        .map(|(index, _)| windows[*index].id.clone())
        .collect();
    let mut frames = vec![FrameInsets::default(); windows.len()];
    for hint in frame_hints.values() {
        hint.frame()?;
    }
    let mut measured =
        measure::prepare_and_measure(work, monitor_id, windows, handles, &mut frames)?;
    let hints = frames::fill_missing(
        monitor_id,
        windows,
        handles,
        &measured,
        &frames,
        frame_hints,
        fallback_hint,
    )?;
    frames::apply(windows, &active, &hints, &mut frames)?;
    autofit::apply_if_autofit(
        work,
        mode,
        columns,
        gap,
        margin,
        grid_options,
        windows,
        handles,
        &mut measured,
        &mut frames,
    )?;
    timing.measure_ms = phase.elapsed().as_secs_f64() * 1000.0;
    let phase = Instant::now();
    let points = positions_for_active_with_grid(
        work,
        windows,
        mode,
        columns,
        gap,
        margin,
        &active,
        &frames,
        grid_options,
    )?;
    timing.plan_ms = phase.elapsed().as_secs_f64() * 1000.0;
    let phase = Instant::now();
    let mut requests = Vec::with_capacity(handles.len());
    for ((index, hwnd), actual) in handles.iter().zip(&measured) {
        let (x, y) = points[*index];
        if (actual.visible.left, actual.visible.top) == (x, y) {
            timing.unchanged += 1;
            continue;
        }
        timing.moved += 1;
        requests.push((*hwnd, x, y, *actual));
    }
    timing.position = crate::multi_position_batch::place(&requests, asynchronous)?;
    timing.move_ms = phase.elapsed().as_secs_f64() * 1000.0;
    let phase = Instant::now();
    let geometries =
        measure::verify_placed(windows, handles, &measured, &points, capture_geometry)?;
    timing.verify_ms = phase.elapsed().as_secs_f64() * 1000.0;
    Ok(LayoutReport {
        count: handles.len(),
        geometries,
        timing,
    })
}

#[cfg(test)]
#[cfg(feature = "win32-desktop-tests")]
use crate::multi_window_bounds;
#[cfg(test)]
#[cfg(feature = "win32-desktop-tests")]
use measure::kept_geometry;

#[cfg(test)]
#[cfg(feature = "win32-desktop-tests")]
#[path = "multi_layout_engine_tests.rs"]
mod tests;

#[cfg(test)]
#[cfg(feature = "win32-desktop-tests")]
#[path = "multi_layout_drift_tests.rs"]
mod drift_tests;

#[cfg(test)]
#[cfg(feature = "win32-desktop-tests")]
#[path = "multi_layout_overlap_tests.rs"]
mod overlap_tests;
