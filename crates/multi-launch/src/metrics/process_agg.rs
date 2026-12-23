//! 进程内存与句柄/图形对象样本序列归约（起止、峰值与净增量）。

use crate::metrics::{
    process_win32::ProcessSample,
    stats::{signed_delta_u32, signed_delta_u64},
    types::MetricValue,
};
use serde::{Deserialize, Serialize};

/// 内存工作集、峰值工作集与私有字节（Private Bytes）峰值及净增量汇总。
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct MemorySummary {
    pub start_working_set_bytes: MetricValue<u64>,
    pub end_working_set_bytes: MetricValue<u64>,
    pub peak_working_set_bytes: MetricValue<u64>,
    pub delta_working_set_bytes: MetricValue<i64>,
    pub start_private_bytes: MetricValue<u64>,
    pub end_private_bytes: MetricValue<u64>,
    pub peak_private_bytes: MetricValue<u64>,
    pub delta_private_bytes: MetricValue<i64>,
    pub page_fault_delta: MetricValue<i64>,
}

/// 内核句柄、GDI 对象与 USER 对象的起止值、峰值及净增量汇总。
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct HandleSummary {
    pub kernel_start: MetricValue<u32>,
    pub kernel_end: MetricValue<u32>,
    pub kernel_peak: MetricValue<u32>,
    pub kernel_delta: MetricValue<i64>,
    pub gdi_start: MetricValue<u32>,
    pub gdi_end: MetricValue<u32>,
    pub gdi_peak: MetricValue<u32>,
    pub gdi_delta: MetricValue<i64>,
    pub user_start: MetricValue<u32>,
    pub user_end: MetricValue<u32>,
    pub user_peak: MetricValue<u32>,
    pub user_delta: MetricValue<i64>,
}

/// 根据采样序列归约工作集与 Private Bytes 的起止、峰值与净增量。
pub fn summarize_memory(samples: &[ProcessSample]) -> MemorySummary {
    let measured: Vec<_> = samples.iter().filter_map(|s| s.memory.measured()).collect();
    let (Some(first), Some(last)) = (measured.first(), measured.last()) else {
        return MemorySummary {
            start_working_set_bytes: MetricValue::NotRead,
            end_working_set_bytes: MetricValue::NotRead,
            peak_working_set_bytes: MetricValue::NotRead,
            delta_working_set_bytes: MetricValue::NotRead,
            start_private_bytes: MetricValue::NotRead,
            end_private_bytes: MetricValue::NotRead,
            peak_private_bytes: MetricValue::NotRead,
            delta_private_bytes: MetricValue::NotRead,
            page_fault_delta: MetricValue::NotRead,
        };
    };
    let peak_ws = measured
        .iter()
        .map(|item| item.peak_working_set_bytes.max(item.working_set_bytes))
        .max()
        .unwrap_or(last.peak_working_set_bytes);
    let peak_priv = measured
        .iter()
        .map(|item| item.private_bytes)
        .max()
        .unwrap_or(last.private_bytes);
    MemorySummary {
        start_working_set_bytes: MetricValue::Measured(first.working_set_bytes),
        end_working_set_bytes: MetricValue::Measured(last.working_set_bytes),
        peak_working_set_bytes: MetricValue::Measured(peak_ws),
        delta_working_set_bytes: MetricValue::Measured(signed_delta_u64(
            first.working_set_bytes,
            last.working_set_bytes,
        )),
        start_private_bytes: MetricValue::Measured(first.private_bytes),
        end_private_bytes: MetricValue::Measured(last.private_bytes),
        peak_private_bytes: MetricValue::Measured(peak_priv),
        delta_private_bytes: MetricValue::Measured(signed_delta_u64(
            first.private_bytes,
            last.private_bytes,
        )),
        page_fault_delta: MetricValue::Measured(signed_delta_u32(
            first.page_faults,
            last.page_faults,
        )),
    }
}

/// 根据采样序列归约内核句柄、GDI 与 USER 对象的起止、峰值与净增量。
pub fn summarize_handles(samples: &[ProcessSample]) -> HandleSummary {
    let (k0, k1, kp, kd) = series_u32(samples, |s| &s.handles.kernel_handles, None);
    let (g0, g1, gp, gd) = series_u32(
        samples,
        |s| &s.handles.gdi_objects,
        Some(|s| &s.handles.gdi_peak),
    );
    let (u0, u1, up, ud) = series_u32(
        samples,
        |s| &s.handles.user_objects,
        Some(|s| &s.handles.user_peak),
    );
    HandleSummary {
        kernel_start: k0,
        kernel_end: k1,
        kernel_peak: kp,
        kernel_delta: kd,
        gdi_start: g0,
        gdi_end: g1,
        gdi_peak: gp,
        gdi_delta: gd,
        user_start: u0,
        user_end: u1,
        user_peak: up,
        user_delta: ud,
    }
}

/// 抽取某组 `MetricValue<u32>` 的首值、末值、峰值与有符号增量。
fn series_u32(
    samples: &[ProcessSample],
    pick: impl Fn(&ProcessSample) -> &MetricValue<u32>,
    peak_pick: Option<fn(&ProcessSample) -> &MetricValue<u32>>,
) -> (
    MetricValue<u32>,
    MetricValue<u32>,
    MetricValue<u32>,
    MetricValue<i64>,
) {
    let values: Vec<u32> = samples
        .iter()
        .filter_map(|s| pick(s).measured().copied())
        .collect();
    let (Some(&first), Some(&last)) = (values.first(), values.last()) else {
        let fb = samples
            .first()
            .map(|s| pick(s).clone())
            .unwrap_or(MetricValue::NotRead);
        return (fb.clone(), fb.clone(), fb, MetricValue::NotRead);
    };
    let mut peak = values.iter().copied().max().unwrap_or(last);
    if let Some(extra) = peak_pick {
        for s in samples {
            if let Some(&v) = extra(s).measured() {
                peak = peak.max(v);
            }
        }
    }
    (
        MetricValue::Measured(first),
        MetricValue::Measured(last),
        MetricValue::Measured(peak),
        MetricValue::Measured(signed_delta_u32(first, last)),
    )
}
