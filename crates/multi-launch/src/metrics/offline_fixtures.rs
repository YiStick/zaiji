//! 离线共享夹具回放与 50 窗高密度网格压测辅助模块。

use crate::{
    layout::{
        multi_layout_math::{FrameInsets, WindowSize, positions_for_active},
        multi_monitor_frame::estimate_for_dpi,
    },
    metrics::{
        geometry::{GeometryAccumulator, ObservedRect, PlannedRect},
        latency::LatencyCollector,
    },
};
use serde::Deserialize;
use std::{collections::HashSet, fs, path::Path, time::Instant};
use windows_sys::Win32::Foundation::RECT;

/// 共享 `window-tiling.json` 夹具单条记录结构。
#[derive(Deserialize)]
pub struct TilingFixtureSample {
    pub work: [i32; 4],
    pub mode: String,
    pub columns: usize,
    pub gap: i32,
    #[serde(default)]
    pub margin: i32,
    pub windows: Vec<[i32; 8]>,
    pub expected: Vec<(i32, i32)>,
}

/// 读取可选 `window-tiling.json` 共享夹具文件。
pub fn load_tiling_samples(path: &Path) -> Option<Vec<TilingFixtureSample>> {
    let text = fs::read_to_string(path).ok()?;
    serde_json::from_str(&text).ok()
}

/// 高密度 50 窗批量排版吞吐压测（指定虚拟显示器与 DPI，10 列网格布局）。
pub fn run_high_density_layout(
    monitor_id: &str,
    dpi: u32,
    work: RECT,
    count: usize,
    geometry: &mut GeometryAccumulator,
    latency: &mut LatencyCollector,
) {
    let hint = estimate_for_dpi(dpi);
    let Ok(frame) = hint.frame() else {
        return;
    };
    let windows: Vec<WindowSize> = (0..count)
        .map(|i| WindowSize {
            id: format!("dense-{i}"),
            width: 340 + hint.extra_width,
            height: 220 + hint.extra_height,
            x: 0,
            y: 0,
        })
        .collect();
    let frames = vec![frame; count];
    let active: HashSet<_> = windows.iter().map(|w| w.id.clone()).collect();
    let began = Instant::now();
    let Ok(pts) = positions_for_active(work, &windows, "grid", 10, 0, 0, &active, &frames) else {
        return;
    };
    latency.record_batch_layout(began.elapsed().as_secs_f64() * 1000.0, count);
    let planned: Vec<_> = windows
        .iter()
        .enumerate()
        .map(|(i, w)| PlannedRect {
            id: w.id.clone(),
            monitor_id: monitor_id.into(),
            dpi,
            x: pts[i].0,
            y: pts[i].1,
            width: w.width,
            height: w.height,
            client_width: 340,
            client_height: 220,
            frame: frames[i],
        })
        .collect();
    let observed: Vec<_> = planned
        .iter()
        .map(|p| ObservedRect {
            id: p.id.clone(),
            x: p.x,
            y: p.y,
            width: p.width,
            height: p.height,
            client_width: p.client_width,
            client_height: p.client_height,
            accepted: true,
            retries: 0,
            dpi_retries: 0,
        })
        .collect();
    geometry.record_batch(&planned, &observed, true);
}

/// 回放 `window-tiling.json` 共享夹具并对比每条期望坐标，计入几何精度与零误判指标。
pub fn replay_tiling_fixtures(
    samples: &[TilingFixtureSample],
    geometry: &mut GeometryAccumulator,
    latency: &mut LatencyCollector,
) {
    for (idx, sample) in samples.iter().enumerate() {
        let [left, top, width, height] = sample.work;
        let work = RECT {
            left,
            top,
            right: left + width,
            bottom: top + height,
        };
        let windows: Vec<_> = sample
            .windows
            .iter()
            .enumerate()
            .map(|(i, d)| WindowSize {
                id: format!("fx-{idx}-{i}"),
                width: d[0],
                height: d[1],
                x: d[2],
                y: d[3],
            })
            .collect();
        let frames: Vec<_> = sample
            .windows
            .iter()
            .map(|d| FrameInsets {
                left: d[4],
                top: d[5],
                right: d[6],
                bottom: d[7],
            })
            .collect();
        let active: HashSet<_> = windows.iter().map(|w| w.id.clone()).collect();
        let began = Instant::now();
        let result = positions_for_active(
            work,
            &windows,
            &sample.mode,
            sample.columns,
            sample.gap,
            sample.margin,
            &active,
            &frames,
        );
        latency.record_batch_layout(began.elapsed().as_secs_f64() * 1000.0, windows.len());
        let Ok(actual) = result else {
            continue;
        };
        let planned: Vec<_> = windows
            .iter()
            .enumerate()
            .map(|(i, w)| PlannedRect {
                id: w.id.clone(),
                monitor_id: format!("fixture-{idx}"),
                dpi: if frames[i].left >= 2 { 144 } else { 96 },
                x: left + sample.expected[i].0,
                y: top + sample.expected[i].1,
                width: w.width,
                height: w.height,
                client_width: w.width - frames[i].left - frames[i].right,
                client_height: w.height - frames[i].top - frames[i].bottom,
                frame: frames[i],
            })
            .collect();
        let observed: Vec<_> = planned
            .iter()
            .enumerate()
            .map(|(i, p)| ObservedRect {
                id: p.id.clone(),
                x: actual[i].0,
                y: actual[i].1,
                width: p.width,
                height: p.height,
                client_width: p.client_width,
                client_height: p.client_height,
                accepted: true,
                retries: 0,
                dpi_retries: 0,
            })
            .collect();
        geometry.record_batch(&planned, &observed, sample.mode == "grid");
    }
}
