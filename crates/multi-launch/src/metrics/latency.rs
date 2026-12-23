//! 启动与排版时延分布聚合器：汇总冷/热端到端、批量创建、窗口发现、就绪确认与排版吞吐。

use crate::metrics::{
    stats::{compute_percentiles, throughput_per_sec},
    types::{MetricValue, Percentiles},
};
use serde::{Deserialize, Serialize};

/// 启动与排版全链路时延与吞吐报告（所有时间单位为毫秒）。
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct LatencySuiteReport {
    /// 冷启动端到端编排时延分布（首轮未热身/未到位）。
    pub cold_e2e_ms: MetricValue<Percentiles>,
    /// 热启动/重复编排端到端时延分布。
    pub hot_e2e_ms: MetricValue<Percentiles>,
    /// 批量创建（含队列与错峰策略）单批时延分布。
    pub batch_create_ms: MetricValue<Percentiles>,
    /// 窗口发现轮询单窗时延分布。
    pub window_discovery_ms: MetricValue<Percentiles>,
    /// 就绪与尺寸稳定确认单窗时延分布。
    pub readiness_confirm_ms: MetricValue<Percentiles>,
    /// 批量排版单轮时延分布。
    pub batch_layout_ms: MetricValue<Percentiles>,
    /// 批量排版吞吐（窗口/秒）。
    pub batch_layout_throughput_wps: MetricValue<f64>,
    /// 批量创建吞吐（窗口/秒）。
    pub batch_create_throughput_wps: MetricValue<f64>,
    /// 平均每次窗口发现执行的轮询检查次数。
    pub discovery_checks_avg: MetricValue<f64>,
}

/// 分阶段时延采样累加器，仅收集真实测量样本，未采集的维度输出 `NotRead`。
#[derive(Default)]
pub struct LatencyCollector {
    cold_e2e: Vec<f64>,
    hot_e2e: Vec<f64>,
    batch_create: Vec<f64>,
    batch_create_windows: usize,
    batch_create_total_ms: f64,
    window_discovery: Vec<f64>,
    discovery_checks: Vec<usize>,
    readiness_confirm: Vec<f64>,
    batch_layout: Vec<f64>,
    batch_layout_windows: usize,
    batch_layout_total_ms: f64,
}

impl LatencyCollector {
    /// 记录一次冷启动端到端编排耗时（毫秒）。
    pub fn record_cold_e2e(&mut self, ms: f64) {
        self.cold_e2e.push(ms);
    }

    /// 记录一次热路径/重复编排端到端耗时（毫秒）。
    pub fn record_hot_e2e(&mut self, ms: f64) {
        self.hot_e2e.push(ms);
    }

    /// 记录一次批量创建耗时及本批处理的窗口数。
    pub fn record_batch_create(&mut self, ms: f64, windows: usize) {
        self.batch_create.push(ms);
        self.batch_create_windows = self.batch_create_windows.saturating_add(windows);
        if ms.is_finite() && ms > 0.0 {
            self.batch_create_total_ms += ms;
        }
    }

    /// 记录一次窗口发现耗时（毫秒）及实际检查次数。
    pub fn record_window_discovery(&mut self, ms: f64, checks: usize) {
        self.window_discovery.push(ms);
        self.discovery_checks.push(checks);
    }

    /// 记录一次就绪/尺寸稳定确认耗时（毫秒）。
    pub fn record_readiness_confirm(&mut self, ms: f64) {
        self.readiness_confirm.push(ms);
    }

    /// 记录一次批量排版耗时及本批排版窗口数。
    pub fn record_batch_layout(&mut self, ms: f64, windows: usize) {
        self.batch_layout.push(ms);
        self.batch_layout_windows = self.batch_layout_windows.saturating_add(windows);
        if ms.is_finite() && ms > 0.0 {
            self.batch_layout_total_ms += ms;
        }
    }

    /// 汇总生成全链路时延与吞吐报告，空阶段诚实标记 `NotRead`。
    pub fn finish(self) -> LatencySuiteReport {
        let checks_avg = if self.discovery_checks.is_empty() {
            MetricValue::NotRead
        } else {
            let sum: usize = self.discovery_checks.iter().sum();
            MetricValue::Measured((sum as f64) / (self.discovery_checks.len() as f64))
        };
        LatencySuiteReport {
            cold_e2e_ms: to_percentile_metric(&self.cold_e2e),
            hot_e2e_ms: to_percentile_metric(&self.hot_e2e),
            batch_create_ms: to_percentile_metric(&self.batch_create),
            window_discovery_ms: to_percentile_metric(&self.window_discovery),
            readiness_confirm_ms: to_percentile_metric(&self.readiness_confirm),
            batch_layout_ms: to_percentile_metric(&self.batch_layout),
            batch_layout_throughput_wps: throughput_per_sec(
                self.batch_layout_windows,
                self.batch_layout_total_ms,
            )
            .map_or(MetricValue::NotRead, MetricValue::Measured),
            batch_create_throughput_wps: throughput_per_sec(
                self.batch_create_windows,
                self.batch_create_total_ms,
            )
            .map_or(MetricValue::NotRead, MetricValue::Measured),
            discovery_checks_avg: checks_avg,
        }
    }
}

/// 将原始耗时切片转换为 `MetricValue<Percentiles>`，无样本时返回 `NotRead`。
fn to_percentile_metric(samples: &[f64]) -> MetricValue<Percentiles> {
    compute_percentiles(samples).map_or(MetricValue::NotRead, MetricValue::Measured)
}
