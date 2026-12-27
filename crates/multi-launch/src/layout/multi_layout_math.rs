// 使用完整可见窗口尺寸计算排列，细边框接缝对齐，自定义布局保留用户重叠位置。
use serde::Deserialize;
use std::collections::HashSet;
use windows_sys::Win32::Foundation::RECT;

#[path = "multi_layout_grid.rs"]
pub mod grid;
#[path = "multi_layout_grid_place.rs"]
mod grid_place;
#[path = "multi_layout_modes.rs"]
pub mod modes;
#[path = "multi_layout_rules.rs"]
mod rules;
pub use grid::{GridAlign, GridOptions, GridStyle, autofit_client_size};
pub(crate) use rules::clamp_i32;
pub use rules::{
    COORD_LIMIT, WORK_COORD_LIMIT, autofit_horizontal_insets, autofit_vertical_inset, inside,
    shared_border, shared_vertical_border, valid_coord, valid_size, valid_work_rect,
    validate_layout,
};

// 配置宽高为游戏画面；实际排列前由测量结果替换为完整窗口宽高。
#[derive(Clone, Deserialize)]
pub struct WindowSize {
    // 稳定窗口标识及宽高、工作区相对位置。
    pub id: String,
    pub width: i32,
    pub height: i32,
    pub x: i32,
    pub y: i32,
}

// 可重叠的四条物理边框；top 不包含标题栏，标题文字和按钮始终保留。
#[derive(Clone, Copy, Default)]
pub struct FrameInsets {
    pub left: i32,
    pub top: i32,
    pub right: i32,
    pub bottom: i32,
}

// 同时计算未启动预设和运行窗口，未启动窗口不会阻断当前窗口排列。
// 参数与现有命令或布局协议逐项对应，保持调用契约稳定。
#[allow(clippy::too_many_arguments)]
pub fn positions_for_active(
    work: RECT,
    windows: &[WindowSize],
    mode: &str,
    columns: usize,
    gap: i32,
    margin: i32,
    active: &HashSet<String>,
    frames: &[FrameInsets],
) -> Result<Vec<(i32, i32)>, String> {
    positions_for_active_with_grid(
        work,
        windows,
        mode,
        columns,
        gap,
        margin,
        active,
        frames,
        GridOptions::default(),
    )
}

/// 支持整齐网格三模式（均分列槽/紧凑集中/自适应网格）与九向对齐的完整坐标规划入口。
#[allow(clippy::too_many_arguments)]
pub fn positions_for_active_with_grid(
    work: RECT,
    windows: &[WindowSize],
    mode: &str,
    columns: usize,
    gap: i32,
    margin: i32,
    active: &HashSet<String>,
    frames: &[FrameInsets],
    grid_options: GridOptions,
) -> Result<Vec<(i32, i32)>, String> {
    if !valid_work_rect(work) {
        return Err("目标显示器工作区尺寸无效。".into());
    }
    validate_layout(windows.len(), mode, columns, gap, margin)?;
    for window in windows {
        if !(1..=8192).contains(&window.width) || !(1..=4832).contains(&window.height) {
            return Err("窗口宽高超出允许范围。".into());
        }
        if mode == "custom" && !valid_coord(window.x, window.y) {
            return Err("窗口自定义坐标超出允许范围。".into());
        }
    }
    let mut points = if mode == "grid" {
        grid::grid_positions(work, windows, frames, columns, gap, margin, grid_options)?
    } else {
        let mut out = Vec::with_capacity(windows.len());
        let mut cascade = modes::CascadeCursor::new();
        for (index, window) in windows.iter().enumerate() {
            let frame = frames.get(index).copied().unwrap_or_default();
            let point = match mode {
                "cascade" => cascade.next(index, work, window, frame, gap, margin),
                _ => modes::custom_point(work, window, frame, &out),
            };
            out.push(point);
        }
        out
    };
    let all_ids: HashSet<String> = windows.iter().map(|window| window.id.clone()).collect();
    if mode == "custom" {
        crate::multi_layout_edges::fit_planned(
            work,
            windows,
            frames,
            &all_ids,
            active,
            &mut points,
        )?;
        crate::multi_layout_custom::resolve(work, windows, frames, &all_ids, &mut points);
    }
    let is_legacy_flush_grid = mode == "grid"
        && grid_options.style == GridStyle::Compact
        && grid_options.align_x == GridAlign::Start
        && grid_options.align_y == GridAlign::Start
        && gap == 0
        && margin == 0;
    if mode == "custom" || is_legacy_flush_grid {
        crate::multi_layout_edges::fit_planned(
            work,
            windows,
            frames,
            &all_ids,
            active,
            &mut points,
        )?;
    }
    for (index, window) in windows.iter().enumerate() {
        let edge_margin = if mode == "custom" { 0 } else { margin };
        if active.contains(&window.id)
            && !inside(
                work,
                window,
                frames.get(index).copied().unwrap_or_default(),
                points[index],
                edge_margin,
            )
        {
            return Err("窗口超出目标显示器工作区，请调整尺寸或排列参数。".into());
        }
    }
    Ok(points)
}

#[cfg(test)]
fn positions(
    work: RECT,
    windows: &[WindowSize],
    mode: &str,
    columns: usize,
    gap: i32,
    margin: i32,
) -> Result<Vec<(i32, i32)>, String> {
    positions_for_active(
        work,
        windows,
        mode,
        columns,
        gap,
        margin,
        &windows.iter().map(|window| window.id.clone()).collect(),
        &[],
    )
}

#[cfg(test)]
#[path = "multi_layout_math_tests.rs"]
mod tests;
