//! 性能基准阈值门禁校验：对照基线上下限生成逐项判定与总结论。

use crate::metrics::{
    report::BenchmarkReport,
    stats::bytes_to_mib,
    types::{BaselineThresholds, BenchMode, MetricVerdict, ThresholdCheck},
};

/// 按给定阈值基线校验 6 维度指标，填充 `report.checks` 与最终 `report.verdict`。
pub fn evaluate_thresholds(report: &mut BenchmarkReport, thresholds: &BaselineThresholds) {
    let mode_cfg = match report.environment.mode {
        BenchMode::Offline => &thresholds.offline,
        BenchMode::Win32Fixture => &thresholds.win32_fixture,
    };
    let max_pos = report.geometry.max_abs_dx.max(report.geometry.max_abs_dy);
    let max_size = report.geometry.max_abs_dw.max(report.geometry.max_abs_dh);
    let checks = vec![
        check_max(
            "geometry.max_abs_pos_err",
            "px",
            Some(f64::from(max_pos)),
            f64::from(thresholds.max_abs_pos_err_px),
        ),
        check_max(
            "geometry.max_abs_size_err",
            "px",
            Some(f64::from(max_size)),
            f64::from(thresholds.max_abs_size_err_px),
        ),
        check_min(
            "geometry.zero_false_positive_rate",
            "ratio",
            Some(report.geometry.zero_false_positive_rate),
            thresholds.min_zero_false_positive_rate,
        ),
        check_max(
            "geometry.overlap_area_ratio",
            "ratio",
            Some(report.geometry.overlap_area_ratio),
            thresholds.max_overlap_area_ratio,
        ),
        check_min(
            "geometry.success_rate",
            "ratio",
            Some(report.geometry.success_rate),
            thresholds.min_success_rate,
        ),
        check_max(
            "latency.cold_e2e_p95",
            "ms",
            report.latency.cold_e2e_ms.measured().map(|p| p.p95),
            mode_cfg.max_cold_e2e_p95_ms,
        ),
        check_max(
            "latency.hot_e2e_p95",
            "ms",
            report.latency.hot_e2e_ms.measured().map(|p| p.p95),
            mode_cfg.max_hot_e2e_p95_ms,
        ),
        check_max(
            "latency.batch_layout_p95",
            "ms",
            report.latency.batch_layout_ms.measured().map(|p| p.p95),
            mode_cfg.max_batch_layout_p95_ms,
        ),
        check_min(
            "latency.batch_layout_throughput",
            "win/s",
            report
                .latency
                .batch_layout_throughput_wps
                .measured()
                .copied(),
            mode_cfg.min_batch_layout_throughput_wps,
        ),
        check_max(
            "memory.working_set_delta",
            "MiB",
            report
                .memory
                .delta_working_set_bytes
                .measured()
                .map(|&b| bytes_to_mib(b)),
            mode_cfg.max_working_set_delta_mib,
        ),
        check_max(
            "memory.private_bytes_delta",
            "MiB",
            report
                .memory
                .delta_private_bytes
                .measured()
                .map(|&b| bytes_to_mib(b)),
            mode_cfg.max_private_bytes_delta_mib,
        ),
        check_max(
            "handles.kernel_delta",
            "count",
            report.handles.kernel_delta.measured().map(|&d| d as f64),
            mode_cfg.max_kernel_handle_delta as f64,
        ),
        check_max(
            "handles.gdi_delta",
            "count",
            report.handles.gdi_delta.measured().map(|&d| d as f64),
            mode_cfg.max_gdi_object_delta as f64,
        ),
        check_max(
            "handles.user_delta",
            "count",
            report.handles.user_delta.measured().map(|&d| d as f64),
            mode_cfg.max_user_object_delta as f64,
        ),
    ];
    report.verdict = aggregate_verdict(&checks);
    report.checks = checks;
}

/// 校验上限型指标（`actual <= limit`）；无实测值时标 `Warn` 不伪造通过。
fn check_max(name: &str, unit: &str, actual: Option<f64>, limit: f64) -> ThresholdCheck {
    match actual {
        Some(value) if value <= limit => ThresholdCheck {
            name: name.into(),
            unit: unit.into(),
            actual: Some(value),
            limit,
            verdict: MetricVerdict::Pass,
            detail: format!("{value:.4} <= {limit:.4} {unit}"),
        },
        Some(value) => ThresholdCheck {
            name: name.into(),
            unit: unit.into(),
            actual: Some(value),
            limit,
            verdict: MetricVerdict::Fail,
            detail: format!("超出上限：{value:.4} > {limit:.4} {unit}"),
        },
        None => ThresholdCheck {
            name: name.into(),
            unit: unit.into(),
            actual: None,
            limit,
            verdict: MetricVerdict::Warn,
            detail: "未采集到实测值".into(),
        },
    }
}

/// 校验下限型指标（`actual >= limit`）；无实测值时标 `Warn` 不伪造通过。
fn check_min(name: &str, unit: &str, actual: Option<f64>, limit: f64) -> ThresholdCheck {
    match actual {
        Some(value) if value >= limit => ThresholdCheck {
            name: name.into(),
            unit: unit.into(),
            actual: Some(value),
            limit,
            verdict: MetricVerdict::Pass,
            detail: format!("{value:.4} >= {limit:.4} {unit}"),
        },
        Some(value) => ThresholdCheck {
            name: name.into(),
            unit: unit.into(),
            actual: Some(value),
            limit,
            verdict: MetricVerdict::Fail,
            detail: format!("低于下限：{value:.4} < {limit:.4} {unit}"),
        },
        None => ThresholdCheck {
            name: name.into(),
            unit: unit.into(),
            actual: None,
            limit,
            verdict: MetricVerdict::Warn,
            detail: "未采集到实测值".into(),
        },
    }
}

/// 合并全部门禁项结论：存在任一 `Fail` 即整体 `Fail`，否则有 `Warn` 则 `Warn`。
fn aggregate_verdict(checks: &[ThresholdCheck]) -> MetricVerdict {
    if checks.iter().any(|c| c.verdict == MetricVerdict::Fail) {
        MetricVerdict::Fail
    } else if checks.iter().any(|c| c.verdict == MetricVerdict::Warn) {
        MetricVerdict::Warn
    } else {
        MetricVerdict::Pass
    }
}
