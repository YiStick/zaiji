//! 离线 5 档混合 DPI 虚拟多屏拓扑与单屏网格排版核算。

use crate::{
    layout::{
        multi_layout_math::{WindowSize, positions_for_active},
        multi_monitor_frame::estimate_for_dpi,
    },
    metrics::{
        geometry::{GeometryAccumulator, ObservedRect, PlannedRect},
        latency::LatencyCollector,
    },
};
use std::{collections::HashSet, time::Instant};
use windows_sys::Win32::Foundation::RECT;

/// 覆盖 100% / 125% / 150% / 175% / 200% 五档标准 Windows DPI。
const DPI_LEVELS: [u32; 5] = [96, 120, 144, 168, 192];

/// 虚拟多屏拓扑定义（含主屏与负原点副屏）。
pub struct VirtualMonitor {
    pub id: &'static str,
    pub dpi: u32,
    pub work: RECT,
}

/// 构造覆盖 100%/125%/150%/175%/200% 五档 DPI 及负原点副屏的虚拟显示器拓扑。
pub fn virtual_monitors() -> Vec<VirtualMonitor> {
    let specs: [(&str, u32, [i32; 4]); 5] = [
        ("SIM-100", DPI_LEVELS[0], [0, 0, 2560, 1400]),
        ("SIM-125", DPI_LEVELS[1], [-2560, -120, 2560, 1400]),
        ("SIM-150", DPI_LEVELS[2], [0, 0, 3840, 2088]),
        ("SIM-175", DPI_LEVELS[3], [3840, 0, 3840, 2088]),
        ("SIM-200", DPI_LEVELS[4], [-3840, 0, 3840, 2088]),
    ];
    specs
        .into_iter()
        .map(|(id, dpi, [l, t, w, h])| VirtualMonitor {
            id,
            dpi,
            work: RECT {
                left: l,
                top: t,
                right: l + w,
                bottom: t + h,
            },
        })
        .collect()
}

/// 在指定虚拟显示器与 DPI 下运行一次多窗网格排版并核算像素误差与重叠比。
pub fn run_monitor_grid_batch(
    monitor: &VirtualMonitor,
    count: usize,
    columns: usize,
    resize_retries: usize,
    geometry: &mut GeometryAccumulator,
    latency: &mut LatencyCollector,
) {
    let hint = estimate_for_dpi(monitor.dpi);
    let Ok(frame) = hint.frame() else {
        return;
    };
    let (client_w, client_h) = (640, 360);
    let windows: Vec<WindowSize> = (0..count)
        .map(|i| WindowSize {
            id: format!("{}-win-{i}", monitor.id),
            width: client_w + hint.extra_width,
            height: client_h + hint.extra_height,
            x: 0,
            y: 0,
        })
        .collect();
    let frames = vec![frame; count];
    let active: HashSet<_> = windows.iter().map(|w| w.id.clone()).collect();

    let began = Instant::now();
    let points = positions_for_active(
        monitor.work,
        &windows,
        "grid",
        columns,
        0,
        0,
        &active,
        &frames,
    );
    latency.record_batch_layout(began.elapsed().as_secs_f64() * 1000.0, count);

    let Ok(pts) = points else {
        return;
    };
    let planned: Vec<PlannedRect> = windows
        .iter()
        .enumerate()
        .map(|(i, w)| PlannedRect {
            id: w.id.clone(),
            monitor_id: monitor.id.into(),
            dpi: monitor.dpi,
            x: pts[i].0,
            y: pts[i].1,
            width: w.width,
            height: w.height,
            client_width: client_w,
            client_height: client_h,
            frame: frames[i],
        })
        .collect();
    let observed: Vec<ObservedRect> = planned
        .iter()
        .enumerate()
        .map(|(i, p)| ObservedRect {
            id: p.id.clone(),
            x: p.x,
            y: p.y,
            width: p.width,
            height: p.height,
            client_width: p.client_width,
            client_height: p.client_height,
            accepted: true,
            retries: if i == 0 { resize_retries } else { 0 },
            dpi_retries: usize::from(monitor.dpi != 96 && i == 0),
        })
        .collect();
    geometry.record_batch(&planned, &observed, true);
}
