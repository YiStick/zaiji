//! 性能评估报告终端摘要格式化，清晰呈现 6 大指标维度与阈值门禁结论。

use crate::metrics::{
    report::BenchmarkReport,
    stats::bytes_to_mib,
    types::{MetricValue, Percentiles},
};
use std::fmt::Write;

/// 将综合性能报告渲染为结构化多行中文摘要。
pub fn format_summary(report: &BenchmarkReport) -> String {
    let mut out = String::with_capacity(2048);
    let _ = writeln!(
        out,
        "=== 崽记多开核心性能评估报告 [mode={}, iterations={}, cores={}, verdict={:?}] ===",
        report.environment.mode.as_str(),
        report.environment.iterations,
        report.environment.logical_cores,
        report.verdict
    );
    let _ = writeln!(
        out,
        "[1. CPU] 启动期: user={} kernel={} avg_norm={} peak_norm={} | 稳态: user={} kernel={} avg_norm={} peak_norm={}",
        fmt_ms(&report.cpu_startup.user_ms),
        fmt_ms(&report.cpu_startup.kernel_ms),
        fmt_pct(&report.cpu_startup.avg_normalized_cpu_pct),
        fmt_pct(&report.cpu_startup.peak_normalized_cpu_pct),
        fmt_ms(&report.cpu_steady.user_ms),
        fmt_ms(&report.cpu_steady.kernel_ms),
        fmt_pct(&report.cpu_steady.avg_normalized_cpu_pct),
        fmt_pct(&report.cpu_steady.peak_normalized_cpu_pct),
    );
    let _ = writeln!(
        out,
        "[2. GPU/DWM] 硬件GPU={} 软件GPU={} 显存峰值={} 显存增量={} | DWM启用={} 刷新增量={} 丢帧增量={} DwmFlush={}",
        report.gpu.hardware_adapter_count,
        report.gpu.software_adapter_count,
        fmt_mib_u64(&report.gpu.local_vram_peak_bytes),
        fmt_mib_i64(&report.gpu.local_vram_delta_bytes),
        fmt_bool(&report.gpu.dwm.enabled),
        fmt_u64(&report.gpu.dwm.refresh_delta),
        fmt_u64(&report.gpu.dwm.frames_dropped_delta),
        fmt_ms(&report.gpu.dwm.dwm_flush_ms),
    );
    let _ = writeln!(
        out,
        "[3. 内存] WS峰值={} WS增量={} | PrivateBytes峰值={} Private增量={} | 缺页增量={}",
        fmt_mib_u64(&report.memory.peak_working_set_bytes),
        fmt_mib_i64(&report.memory.delta_working_set_bytes),
        fmt_mib_u64(&report.memory.peak_private_bytes),
        fmt_mib_i64(&report.memory.delta_private_bytes),
        fmt_i64(&report.memory.page_fault_delta),
    );
    let _ = writeln!(
        out,
        "[4. 句柄/图形对象] Kernel={} (peak={}, delta={}) | GDI={} (peak={}, delta={}) | USER={} (peak={}, delta={})",
        fmt_u32(&report.handles.kernel_end),
        fmt_u32(&report.handles.kernel_peak),
        fmt_i64(&report.handles.kernel_delta),
        fmt_u32(&report.handles.gdi_end),
        fmt_u32(&report.handles.gdi_peak),
        fmt_i64(&report.handles.gdi_delta),
        fmt_u32(&report.handles.user_end),
        fmt_u32(&report.handles.user_peak),
        fmt_i64(&report.handles.user_delta),
    );
    let _ = writeln!(
        out,
        "[5. DPI与几何精度] 覆盖DPI={:?} 窗口样本={} | 最大误差(Δx={},Δy={},Δw={},Δh={})px | 零误判率={:.4} 重叠面积比={:.6} 重试={} DPI纠偏={} 成功率={:.4}",
        report.geometry.dpi_levels_tested,
        report.geometry.total_windows,
        report.geometry.max_abs_dx,
        report.geometry.max_abs_dy,
        report.geometry.max_abs_dw,
        report.geometry.max_abs_dh,
        report.geometry.zero_false_positive_rate,
        report.geometry.overlap_area_ratio,
        report.geometry.total_retries,
        report.geometry.total_dpi_retries,
        report.geometry.success_rate,
    );
    let _ = writeln!(
        out,
        "[6. 启动与排版时延] 冷E2E={} | 热E2E={} | 批量创建={} | 窗口发现={} | 就绪确认={} | 批量排版={} (吞吐={})",
        fmt_pcts(&report.latency.cold_e2e_ms),
        fmt_pcts(&report.latency.hot_e2e_ms),
        fmt_pcts(&report.latency.batch_create_ms),
        fmt_pcts(&report.latency.window_discovery_ms),
        fmt_pcts(&report.latency.readiness_confirm_ms),
        fmt_pcts(&report.latency.batch_layout_ms),
        fmt_rate(&report.latency.batch_layout_throughput_wps),
    );
    if !report.checks.is_empty() {
        let _ = writeln!(out, "--- 阈值门禁明细 ({}) ---", report.checks.len());
        for item in &report.checks {
            let _ = writeln!(out, "  [{:?}] {}: {}", item.verdict, item.name, item.detail);
        }
    }
    out
}

fn fmt_status<T>(val: &MetricValue<T>, render: impl FnOnce(&T) -> String) -> String {
    match val {
        MetricValue::Measured(v) => render(v),
        MetricValue::NotRead => "未读取".into(),
        MetricValue::Unsupported { reason } => format!("不支持({reason})"),
        MetricValue::ReadFailed { code, message } => format!("失败({code:?}:{message})"),
    }
}

fn fmt_ms(v: &MetricValue<f64>) -> String {
    fmt_status(v, |x| format!("{x:.2}ms"))
}
fn fmt_pct(v: &MetricValue<f64>) -> String {
    fmt_status(v, |x| format!("{x:.2}%"))
}
fn fmt_rate(v: &MetricValue<f64>) -> String {
    fmt_status(v, |x| format!("{x:.1} win/s"))
}
fn fmt_mib_u64(v: &MetricValue<u64>) -> String {
    fmt_status(v, |&b| format!("{:.2}MiB", (b as f64) / (1024.0 * 1024.0)))
}
fn fmt_mib_i64(v: &MetricValue<i64>) -> String {
    fmt_status(v, |&b| format!("{:+.2}MiB", bytes_to_mib(b)))
}
fn fmt_u32(v: &MetricValue<u32>) -> String {
    fmt_status(v, |&x| x.to_string())
}
fn fmt_u64(v: &MetricValue<u64>) -> String {
    fmt_status(v, |&x| x.to_string())
}
fn fmt_i64(v: &MetricValue<i64>) -> String {
    fmt_status(v, |&x| format!("{x:+}"))
}
fn fmt_bool(v: &MetricValue<bool>) -> String {
    fmt_status(v, |&x| x.to_string())
}
fn fmt_pcts(v: &MetricValue<Percentiles>) -> String {
    fmt_status(v, |p| {
        format!("P50={:.2}/P95={:.2}/P99={:.2}ms", p.p50, p.p95, p.p99)
    })
}
