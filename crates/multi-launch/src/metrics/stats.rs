//! 纯数学统计归约：分位数插值、吞吐量与有符号增量计算，无外部依赖且不伪造空样本。

use crate::metrics::types::Percentiles;

/// 根据样本序列计算最小值、P50/P95/P99、最大值与均值；空样本或全非有限值返回 None。
pub fn compute_percentiles(samples: &[f64]) -> Option<Percentiles> {
    let mut values: Vec<f64> = samples
        .iter()
        .copied()
        .filter(|value| value.is_finite())
        .collect();
    if values.is_empty() {
        return None;
    }
    values.sort_by(f64::total_cmp);
    let count = values.len();
    let sum: f64 = values.iter().sum();
    Some(Percentiles {
        count,
        min: values[0],
        p50: quantile_sorted(&values, 0.50),
        p95: quantile_sorted(&values, 0.95),
        p99: quantile_sorted(&values, 0.99),
        max: values[count - 1],
        mean: sum / (count as f64),
    })
}

/// 在已升序的非空数组中按线性插值法（Type-7 / R-7）提取指定分位点 `q ∈ [0.0, 1.0]`。
pub fn quantile_sorted(sorted: &[f64], q: f64) -> f64 {
    if sorted.is_empty() {
        return 0.0;
    }
    let clamped = q.clamp(0.0, 1.0);
    if sorted.len() == 1 {
        return sorted[0];
    }
    let rank = clamped * ((sorted.len() - 1) as f64);
    let lower = rank.floor() as usize;
    let upper = rank.ceil() as usize;
    if lower == upper {
        sorted[lower]
    } else {
        let weight = rank - (lower as f64);
        sorted[lower] + (sorted[upper] - sorted[lower]) * weight
    }
}

/// 计算单位时间吞吐量（次或窗口/秒）；当操作数为 0 或耗时非正/非有限时返回 None。
pub fn throughput_per_sec(operations: usize, elapsed_ms: f64) -> Option<f64> {
    if operations == 0 || !elapsed_ms.is_finite() || elapsed_ms <= 0.0 {
        return None;
    }
    Some((operations as f64) / (elapsed_ms / 1000.0))
}

/// 计算两个无符号计数器的有符号差值（end - start），保留回落负值并避免溢出。
pub fn signed_delta_u64(start: u64, end: u64) -> i64 {
    if end >= start {
        i64::try_from(end - start).unwrap_or(i64::MAX)
    } else {
        -i64::try_from(start - end).unwrap_or(i64::MAX)
    }
}

/// 计算两个 `u32` 计数器的有符号差值（end - start）。
pub fn signed_delta_u32(start: u32, end: u32) -> i64 {
    i64::from(end) - i64::from(start)
}

/// 将字节数换算为 MiB（1024 * 1024）。
pub fn bytes_to_mib(bytes: i64) -> f64 {
    (bytes as f64) / (1024.0 * 1024.0)
}

#[cfg(test)]
mod edge_tests {
    use super::*;
    use crate::{
        layout::multi_layout_math::FrameInsets,
        metrics::geometry::{GeometryAccumulator, ObservedRect, PlannedRect},
    };

    #[test]
    fn handles_empty_quantile_and_extreme_i32_min_geometry_without_overflow() {
        assert_eq!(quantile_sorted(&[], 0.5), 0.0);
        let mut acc = GeometryAccumulator::default();
        let planned = [PlannedRect {
            id: "1".into(),
            monitor_id: "m".into(),
            dpi: 96,
            x: i32::MAX,
            y: 0,
            width: 800,
            height: 600,
            client_width: 800,
            client_height: 600,
            frame: FrameInsets::default(),
        }];
        let observed = [ObservedRect {
            id: "1".into(),
            x: i32::MIN,
            y: i32::MIN,
            width: 800,
            height: 600,
            client_width: 800,
            client_height: 600,
            accepted: false,
            retries: 0,
            dpi_retries: 0,
        }];
        acc.record_batch(&planned, &observed, true);
        let report = acc.finish();
        assert_eq!(report.max_abs_dx, i32::MAX);
        assert_eq!(report.max_abs_dy, i32::MAX);
    }
}
