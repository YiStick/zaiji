//! DPI 与窗口几何精度评估器（纯计算）：衡量多屏混合 DPI 误差、零误判率与去边框重叠面积比。

use crate::layout::multi_layout_math::FrameInsets;
use crate::metrics::stats::compute_percentiles;
use serde::{Deserialize, Serialize};
use std::collections::BTreeSet;

/// 单个窗口的期望物理几何（目标可见外框、客户区宽高及所属屏幕 DPI）。
#[derive(Clone)]
pub struct PlannedRect {
    /// 窗口标识、目标显示器标识与有效 DPI（如 96/120/144/168/192）。
    pub id: String,
    pub monitor_id: String,
    pub dpi: u32,
    /// 目标可见外框左上角坐标与完整可见宽高（物理像素）。
    pub x: i32,
    pub y: i32,
    pub width: i32,
    pub height: i32,
    /// 目标客户区宽高与可共享细边框。
    pub client_width: i32,
    pub client_height: i32,
    pub frame: FrameInsets,
}

/// 单个窗口实测（或模拟落位）的物理几何及系统判定结果。
#[derive(Clone, Debug)]
pub struct ObservedRect {
    /// 对应窗口标识与实测可见外框/客户区几何。
    pub id: String,
    pub x: i32,
    pub y: i32,
    pub width: i32,
    pub height: i32,
    pub client_width: i32,
    pub client_height: i32,
    /// 核心判定逻辑是否接受本窗口为“排版/尺寸已精确完成”。
    pub accepted: bool,
    /// 普通重试次数与跨 DPI 边框偏移纠偏次数。
    pub retries: usize,
    pub dpi_retries: usize,
}

/// DPI 与窗口几何配置精度汇总报告。
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct GeometryAccuracyReport {
    /// 评估批次数、窗口样本总数与覆盖的 DPI 档位列表（升序）。
    pub total_batches: usize,
    pub total_windows: usize,
    pub dpi_levels_tested: Vec<u32>,
    /// 最大绝对位置误差（Δx/Δy）与尺寸误差（Δw/Δh），单位物理像素。
    pub max_abs_dx: i32,
    pub max_abs_dy: i32,
    pub max_abs_dw: i32,
    pub max_abs_dh: i32,
    /// 位置与尺寸误差 P95（物理像素）。
    pub pos_err_p95_px: f64,
    pub size_err_p95_px: f64,
    /// 误判统计：存在像素残差却判成功（false_positives）与精确达标却判失败（false_negatives）。
    pub false_positives: usize,
    pub false_negatives: usize,
    /// 零误判率：1.0 - (false_positives + false_negatives) / total_windows。
    pub zero_false_positive_rate: f64,
    /// 非重叠模式下扣除合法共享细边框后的客户区重叠面积比（重叠面积 / 总窗口面积）。
    pub overlap_area_ratio: f64,
    /// 累计重试与跨 DPI 纠偏次数，以及整体精确达标成功率。
    pub total_retries: usize,
    pub total_dpi_retries: usize,
    pub success_rate: f64,
}

/// 几何精度累加器：跨多批、多屏、多 DPI 档位汇总统计。
#[derive(Default)]
pub struct GeometryAccumulator {
    total_batches: usize,
    total_windows: usize,
    succeeded_windows: usize,
    dpi_levels: BTreeSet<u32>,
    max_abs_dx: i32,
    max_abs_dy: i32,
    max_abs_dw: i32,
    max_abs_dh: i32,
    pos_errors: Vec<f64>,
    size_errors: Vec<f64>,
    false_positives: usize,
    false_negatives: usize,
    overlap_area_sum: u128,
    total_area_sum: u128,
    total_retries: usize,
    total_dpi_retries: usize,
}

impl GeometryAccumulator {
    /// 累加一个同屏批次的计划与实测几何；`expect_disjoint` 为真时计算去边框重叠面积。
    pub fn record_batch(
        &mut self,
        planned: &[PlannedRect],
        observed: &[ObservedRect],
        expect_disjoint: bool,
    ) {
        self.total_batches += 1;
        for (plan, obs) in planned.iter().zip(observed) {
            self.total_windows += 1;
            self.dpi_levels.insert(plan.dpi);
            let dx = obs.x.saturating_sub(plan.x).abs();
            let dy = obs.y.saturating_sub(plan.y).abs();
            let dw = obs.client_width.saturating_sub(plan.client_width).abs();
            let dh = obs.client_height.saturating_sub(plan.client_height).abs();
            let outer_dw = obs.width.saturating_sub(plan.width).abs();
            let outer_dh = obs.height.saturating_sub(plan.height).abs();
            self.max_abs_dx = self.max_abs_dx.max(dx);
            self.max_abs_dy = self.max_abs_dy.max(dy);
            self.max_abs_dw = self.max_abs_dw.max(dw).max(outer_dw);
            self.max_abs_dh = self.max_abs_dh.max(dh).max(outer_dh);
            self.pos_errors.push(f64::from(dx.max(dy)));
            self.size_errors
                .push(f64::from(dw.max(dh).max(outer_dw).max(outer_dh)));
            let exact = dx == 0 && dy == 0 && dw == 0 && dh == 0 && outer_dw == 0 && outer_dh == 0;
            if exact && obs.accepted {
                self.succeeded_windows += 1;
            }
            if !exact && obs.accepted {
                self.false_positives += 1;
            }
            if exact && !obs.accepted {
                self.false_negatives += 1;
            }
            self.total_retries += obs.retries;
            self.total_dpi_retries += obs.dpi_retries;
        }
        if expect_disjoint {
            let (overlap, area) = batch_content_overlap(planned, observed);
            self.overlap_area_sum = self.overlap_area_sum.saturating_add(overlap);
            self.total_area_sum = self.total_area_sum.saturating_add(area);
        }
    }

    /// 输出汇总后的几何精度报告。
    pub fn finish(self) -> GeometryAccuracyReport {
        let total = self.total_windows.max(1) as f64;
        let errors = self.false_positives + self.false_negatives;
        let overlap_area_ratio = if self.total_area_sum == 0 {
            0.0
        } else {
            (self.overlap_area_sum as f64) / (self.total_area_sum as f64)
        };
        GeometryAccuracyReport {
            total_batches: self.total_batches,
            total_windows: self.total_windows,
            dpi_levels_tested: self.dpi_levels.into_iter().collect(),
            max_abs_dx: self.max_abs_dx,
            max_abs_dy: self.max_abs_dy,
            max_abs_dw: self.max_abs_dw,
            max_abs_dh: self.max_abs_dh,
            pos_err_p95_px: compute_percentiles(&self.pos_errors).map_or(0.0, |p| p.p95),
            size_err_p95_px: compute_percentiles(&self.size_errors).map_or(0.0, |p| p.p95),
            false_positives: self.false_positives,
            false_negatives: self.false_negatives,
            zero_false_positive_rate: if self.total_windows == 0 {
                1.0
            } else {
                1.0 - (errors as f64) / total
            },
            overlap_area_ratio,
            total_retries: self.total_retries,
            total_dpi_retries: self.total_dpi_retries,
            success_rate: if self.total_windows == 0 {
                0.0
            } else {
                (self.succeeded_windows as f64) / total
            },
        }
    }
}

/// 计算单批窗口扣除允许共享细边框后的两两重叠面积和与总内容面积和。
pub fn batch_content_overlap(planned: &[PlannedRect], observed: &[ObservedRect]) -> (u128, u128) {
    let boxes: Vec<[i64; 4]> = planned
        .iter()
        .zip(observed)
        .map(|(plan, obs)| {
            let left = i64::from(obs.x) + i64::from(plan.frame.left);
            let top = i64::from(obs.y) + i64::from(plan.frame.top);
            let right = i64::from(obs.x) + i64::from(obs.width) - i64::from(plan.frame.right);
            let bottom = i64::from(obs.y) + i64::from(obs.height) - i64::from(plan.frame.bottom);
            [left, top, right.max(left), bottom.max(top)]
        })
        .collect();
    let mut total_area = 0_u128;
    for rect in &boxes {
        total_area = total_area.saturating_add(rect_area(*rect));
    }
    let mut overlap_area = 0_u128;
    for i in 0..boxes.len() {
        for j in (i + 1)..boxes.len() {
            overlap_area = overlap_area.saturating_add(rect_intersection_area(boxes[i], boxes[j]));
        }
    }
    (overlap_area, total_area)
}

/// 计算矩形面积（宽高均非负）。
fn rect_area(rect: [i64; 4]) -> u128 {
    let w = (rect[2] - rect[0]).max(0) as u128;
    let h = (rect[3] - rect[1]).max(0) as u128;
    w.saturating_mul(h)
}

/// 计算两矩形相交面积（物理像素平方）。
pub fn rect_intersection_area(a: [i64; 4], b: [i64; 4]) -> u128 {
    let left = a[0].max(b[0]);
    let top = a[1].max(b[1]);
    let right = a[2].min(b[2]);
    let bottom = a[3].min(b[3]);
    if right <= left || bottom <= top {
        return 0;
    }
    ((right - left) as u128).saturating_mul((bottom - top) as u128)
}
