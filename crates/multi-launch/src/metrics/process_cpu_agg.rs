//! 进程 CPU 占用与用户/内核态耗时增量归约（支持启动期与稳态多核归一化）。

use crate::metrics::{process_win32::ProcessSample, types::MetricValue};
use serde::{Deserialize, Serialize};

/// 某阶段（启动期或稳态）的 CPU 占用与用户/内核态耗时增量汇总。
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct CpuSummary {
    pub sample_count: usize,
    pub wall_ms: f64,
    pub user_ms: MetricValue<f64>,
    pub kernel_ms: MetricValue<f64>,
    pub total_ms: MetricValue<f64>,
    pub avg_process_cpu_pct: MetricValue<f64>,
    pub peak_process_cpu_pct: MetricValue<f64>,
    pub avg_normalized_cpu_pct: MetricValue<f64>,
    pub peak_normalized_cpu_pct: MetricValue<f64>,
    pub logical_cores: u32,
}

/// 根据有序采样序列归约 CPU 汇总（平均/峰值及用户/内核态增量）。
pub fn summarize_cpu(samples: &[ProcessSample]) -> CpuSummary {
    let cores = samples
        .iter()
        .find_map(|s| s.cpu.measured().map(|cpu| cpu.logical_cores))
        .unwrap_or(1)
        .max(1);
    let measured: Vec<_> = samples
        .iter()
        .filter_map(|s| s.cpu.measured().copied())
        .collect();
    if measured.len() < 2 {
        return empty_cpu_summary(samples.len(), cores);
    }
    let (first, last) = (measured[0], measured[measured.len() - 1]);
    let wall_ms = (last.wall_ms - first.wall_ms).max(0.0);
    let user_ms = last.user_100ns.saturating_sub(first.user_100ns) as f64 / 10_000.0;
    let kernel_ms = last.kernel_100ns.saturating_sub(first.kernel_100ns) as f64 / 10_000.0;
    let total_ms = user_ms + kernel_ms;
    let avg_proc = (wall_ms > 0.0).then_some((total_ms / wall_ms) * 100.0);
    let mut peak_proc = avg_proc.unwrap_or(0.0);
    for pair in measured.windows(2) {
        let dt = pair[1].wall_ms - pair[0].wall_ms;
        if dt >= 1.0 {
            let d_cpu = (pair[1].user_100ns.saturating_sub(pair[0].user_100ns)
                + pair[1].kernel_100ns.saturating_sub(pair[0].kernel_100ns))
                as f64
                / 10_000.0;
            peak_proc = peak_proc.max((d_cpu / dt) * 100.0);
        }
    }
    let avg_val = avg_proc.map_or(MetricValue::NotRead, MetricValue::Measured);
    let peak_val = avg_proc.map_or(MetricValue::NotRead, |_| MetricValue::Measured(peak_proc));
    CpuSummary {
        sample_count: samples.len(),
        wall_ms,
        user_ms: MetricValue::Measured(user_ms),
        kernel_ms: MetricValue::Measured(kernel_ms),
        total_ms: MetricValue::Measured(total_ms),
        avg_process_cpu_pct: avg_val.clone(),
        peak_process_cpu_pct: peak_val.clone(),
        avg_normalized_cpu_pct: avg_val.map(|v| v / f64::from(cores)),
        peak_normalized_cpu_pct: peak_val.map(|v| v / f64::from(cores)),
        logical_cores: cores,
    }
}

/// 样本不足两点时返回诚实标记 `NotRead` 的 CPU 汇总。
fn empty_cpu_summary(sample_count: usize, logical_cores: u32) -> CpuSummary {
    CpuSummary {
        sample_count,
        wall_ms: 0.0,
        user_ms: MetricValue::NotRead,
        kernel_ms: MetricValue::NotRead,
        total_ms: MetricValue::NotRead,
        avg_process_cpu_pct: MetricValue::NotRead,
        peak_process_cpu_pct: MetricValue::NotRead,
        avg_normalized_cpu_pct: MetricValue::NotRead,
        peak_normalized_cpu_pct: MetricValue::NotRead,
        logical_cores,
    }
}
