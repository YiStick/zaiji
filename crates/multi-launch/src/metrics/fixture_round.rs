//! 离屏 Win32 夹具单轮排列执行与逐窗像素几何核验。

use crate::{
    layout::{
        multi_layout_engine::arrange_with_movement,
        multi_layout_math::{WindowSize, positions_for_active},
    },
    metrics::{
        geometry::{GeometryAccumulator, ObservedRect, PlannedRect},
        latency::LatencyCollector,
    },
    window::multi_window_bounds::{bounds, frame},
};
use std::{
    collections::{HashMap, HashSet},
    time::Instant,
};
use windows_sys::Win32::Foundation::{HWND, RECT};

/// 执行一轮真实 `arrange_with_movement` 并按实测 `WindowBounds` 核对每窗像素精度。
#[allow(clippy::too_many_arguments)]
pub fn run_fixture_arrange_round(
    work: RECT,
    monitor_id: &str,
    monitor_dpi: u32,
    handles: &[(usize, HWND)],
    client_size: (i32, i32),
    margin: i32,
    geometry: &mut GeometryAccumulator,
    latency: &mut LatencyCollector,
) -> Result<(), String> {
    let mut windows: Vec<WindowSize> = (0..handles.len())
        .map(|i| WindowSize {
            id: format!("fixture-{i}"),
            width: client_size.0,
            height: client_size.1,
            x: 0,
            y: 0,
        })
        .collect();
    let began = Instant::now();
    let report = arrange_with_movement(
        work,
        &mut windows,
        handles,
        "grid",
        2,
        0,
        margin,
        &HashMap::new(),
        None,
        true,
        monitor_id,
        true,
    )?;
    latency.record_batch_layout(began.elapsed().as_secs_f64() * 1000.0, handles.len());

    let mut frames = Vec::with_capacity(handles.len());
    let mut actuals = Vec::with_capacity(handles.len());
    for &(_, hwnd) in handles {
        let measured = bounds(hwnd)?;
        frames.push(frame(hwnd, &measured));
        actuals.push(measured);
    }
    let active: HashSet<_> = windows.iter().map(|w| w.id.clone()).collect();
    let expected = positions_for_active(work, &windows, "grid", 2, 0, margin, &active, &frames)?;

    let planned: Vec<_> = windows
        .iter()
        .enumerate()
        .map(|(i, w)| PlannedRect {
            id: w.id.clone(),
            monitor_id: monitor_id.into(),
            dpi: monitor_dpi,
            x: expected[i].0,
            y: expected[i].1,
            width: w.width,
            height: w.height,
            client_width: client_size.0,
            client_height: client_size.1,
            frame: frames[i],
        })
        .collect();
    let observed: Vec<_> = actuals
        .iter()
        .enumerate()
        .map(|(i, actual)| ObservedRect {
            id: windows[i].id.clone(),
            x: actual.visible.left,
            y: actual.visible.top,
            width: actual.visible.right - actual.visible.left,
            height: actual.visible.bottom - actual.visible.top,
            client_width: actual.client.right - actual.client.left,
            client_height: actual.client.bottom - actual.client.top,
            accepted: true,
            retries: 0,
            dpi_retries: if i == 0 {
                report.timing.position.dpi_retries
            } else {
                0
            },
        })
        .collect();
    geometry.record_batch(&planned, &observed, true);
    Ok(())
}
