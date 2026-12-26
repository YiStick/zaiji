// 松手后使用所有候选邻窗的真实边界校正整排，拖动顺序不决定最终接缝。
use crate::{
    multi_layout_edges,
    multi_layout_math::{FrameInsets, WindowSize, inside},
    multi_window_bounds,
    multi_window_position::place,
};
use serde::Serialize;
use std::collections::HashSet;
use windows_sys::Win32::{
    Foundation::{HWND, RECT},
    UI::WindowsAndMessaging::IsZoomed,
};

#[derive(Serialize)]
pub struct WindowPosition {
    // 稳定窗口标识及相对目标工作区的最终可见坐标。
    pub id: String,
    pub x: i32,
    pub y: i32,
}

#[derive(Serialize)]
pub struct MoveOutcome {
    // 是否找到目标窗口，以及这次收尾实际涉及的邻窗坐标。
    pub moved: bool,
    pub positions: Vec<WindowPosition>,
}

// 先计算完整结果并验证内容边界，只有被拖窗口加入的同排邻窗可以参与校正。
pub fn plan(
    work: RECT,
    windows: &[WindowSize],
    frames: &[FrameInsets],
    points: &mut [(i32, i32)],
    target: usize,
) -> Result<Vec<usize>, String> {
    if windows.len() != frames.len() || windows.len() != points.len() || target >= windows.len() {
        return Err("拖动窗口数据不完整。".into());
    }
    points[target].0 = multi_layout_edges::snap_x(
        work,
        windows[target].width,
        frames[target],
        points[target].0,
    );
    if !inside(work, &windows[target], frames[target], points[target], 0) {
        return Err("窗口内容超出目标工作区。".into());
    }
    let row = multi_layout_edges::connected_row(target, windows, frames, points);
    let active: HashSet<_> = row.iter().map(|&index| windows[index].id.clone()).collect();
    multi_layout_edges::fit(work, windows, frames, &active, points)?;
    for &index in &row {
        if !inside(work, &windows[index], frames[index], points[index], 0) {
            return Err("接缝校正会裁切窗口内容，已停止移动。".into());
        }
    }
    Ok(row)
}

// 调用者已核实每个 HWND 的托管进程归属；首项是被拖窗口，其他项只作为真实邻窗候选。
pub fn apply(
    work: RECT,
    monitor_id: &str,
    inputs: &[(String, HWND)],
    x: i32,
    y: i32,
) -> Result<MoveOutcome, String> {
    // _operations 与启动和排列共享所有权，避免拖动读到尚未确认尺寸的旧边界。
    let _operations = inputs
        .iter()
        .map(|(_, hwnd)| crate::multi_window_operation::WindowOperation::claim(*hwnd))
        .collect::<Result<Vec<_>, _>>()?;
    if inputs.is_empty() {
        return Ok(MoveOutcome {
            moved: false,
            positions: Vec::new(),
        });
    }
    // 被拖窗口若处于最小化/最大化或位于其他 DPI 显示器，先还原并收敛到目标显示器再测外框。
    // SAFETY: inputs[0].1 已由调用方核实归属，仅读取拖动前的最大化态。
    let was_zoomed = unsafe { IsZoomed(inputs[0].1) != 0 };
    crate::multi_layout_prepare::prepare_on_monitor(inputs[0].1, work, monitor_id)?;
    if was_zoomed
        && let Some(snap) = crate::multi_window_maximize::snapshot(inputs[0].1)
        && multi_window_bounds::bounds(inputs[0].1)?.client_size()
            != (snap.client_width, snap.client_height)
    {
        crate::multi_window_resize::exact(
            inputs[0].1,
            snap.client_width,
            snap.client_height,
            false,
            Default::default(),
        )?;
    }
    let mut windows = Vec::new();
    let mut frames = Vec::new();
    let mut points = Vec::new();
    // client_sizes 保存吸附前的画面大小，外框大小单独由 windows 保存。
    let mut client_sizes = Vec::with_capacity(inputs.len());
    for (id, hwnd) in inputs {
        let actual = multi_window_bounds::bounds(*hwnd)?;
        windows.push(WindowSize {
            id: id.clone(),
            width: actual.visible.right - actual.visible.left,
            height: actual.visible.bottom - actual.visible.top,
            x: 0,
            y: 0,
        });
        frames.push(multi_window_bounds::frame(*hwnd, &actual));
        points.push((actual.visible.left, actual.visible.top));
        client_sizes.push(actual.client_size());
    }
    points[0] = (work.left.saturating_add(x), work.top.saturating_add(y));
    let row = plan(work, &windows, &frames, &mut points, 0)?;
    for &index in &row {
        place(inputs[index].1, points[index].0, points[index].1)?;
    }
    // 回传真实位置，前端保存后不会再用旧候选坐标覆盖刚校正的邻窗。
    let mut positions = Vec::new();
    for &index in &row {
        let actual = multi_window_bounds::bounds(inputs[index].1)?;
        if (actual.visible.left, actual.visible.top) != points[index] {
            return Err("拖动后的接缝位置未稳定，请重试。".into());
        }
        if actual.visible.right - actual.visible.left != windows[index].width
            || actual.visible.bottom - actual.visible.top != windows[index].height
            || actual.client_size() != client_sizes[index]
        {
            return Err("游戏在移动后自行调整了窗口尺寸，请重新确认布局。".into());
        }
        crate::multi_window_maximize::record_normal_measured(inputs[index].1, &actual);
        positions.push(WindowPosition {
            id: inputs[index].0.clone(),
            x: actual.visible.left.saturating_sub(work.left),
            y: actual.visible.top.saturating_sub(work.top),
        });
    }
    Ok(MoveOutcome {
        moved: true,
        positions,
    })
}

#[cfg(test)]
#[path = "multi_drag_layout_tests.rs"]
mod tests;
