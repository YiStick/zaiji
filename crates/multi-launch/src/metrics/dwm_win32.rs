//! DWM 桌面合成器刷新与丢帧/迟帧增量采集器（无合成/无头会话诚实标记不支持）。

use crate::metrics::types::MetricValue;
use serde::{Deserialize, Serialize};
use windows_sys::Win32::Graphics::Dwm::{
    DWM_TIMING_INFO, DwmGetCompositionTimingInfo, DwmIsCompositionEnabled,
};

/// 单点 DWM 合成器帧统计快照。
#[derive(Clone, Debug)]
pub struct DwmSnapshot {
    pub enabled: MetricValue<bool>,
    pub refresh_hz: MetricValue<f64>,
    pub refresh_count: MetricValue<u64>,
    pub frames_dropped: MetricValue<u64>,
    pub frames_missed: MetricValue<u64>,
    pub frames_late: MetricValue<u64>,
}

/// DWM 合成器在基准区间内的刷新与丢帧/迟帧增量，及主动 `DwmFlush` 开销。
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct DwmCompositionSummary {
    pub enabled: MetricValue<bool>,
    pub refresh_hz: MetricValue<f64>,
    pub refresh_delta: MetricValue<u64>,
    pub frames_dropped_delta: MetricValue<u64>,
    pub frames_missed_delta: MetricValue<u64>,
    pub frames_late_delta: MetricValue<u64>,
    pub dwm_flush_ms: MetricValue<f64>,
    pub flush_failures: u32,
}

/// 读取当前桌面合成器启用状态与全局 `DWM_TIMING_INFO`。
pub fn sample_dwm() -> DwmSnapshot {
    let mut enabled_raw = 0_i32;
    // SAFETY: enabled_raw 为栈上有效整型指针。
    let hr_enabled = unsafe { DwmIsCompositionEnabled(&mut enabled_raw) };
    if hr_enabled < 0 {
        let err = MetricValue::failed(Some(hr_enabled), "DwmIsCompositionEnabled 调用失败");
        return DwmSnapshot {
            enabled: MetricValue::failed(Some(hr_enabled), "DwmIsCompositionEnabled 调用失败"),
            refresh_hz: MetricValue::failed(Some(hr_enabled), "DWM 不可用"),
            refresh_count: err.clone(),
            frames_dropped: err.clone(),
            frames_missed: err.clone(),
            frames_late: err,
        };
    }
    if enabled_raw == 0 {
        let reason = "当前会话未启用 DWM 桌面合成";
        return DwmSnapshot {
            enabled: MetricValue::Measured(false),
            refresh_hz: MetricValue::unsupported(reason),
            refresh_count: MetricValue::unsupported(reason),
            frames_dropped: MetricValue::unsupported(reason),
            frames_missed: MetricValue::unsupported(reason),
            frames_late: MetricValue::unsupported(reason),
        };
    }
    let mut timing = DWM_TIMING_INFO {
        cbSize: std::mem::size_of::<DWM_TIMING_INFO>() as u32,
        ..Default::default()
    };
    // SAFETY: timing.cbSize 已正确填写，传入空 HWND 查询全局桌面合成统计。
    let hr_timing = unsafe { DwmGetCompositionTimingInfo(std::ptr::null_mut(), &mut timing) };
    if hr_timing < 0 {
        let err = MetricValue::failed(Some(hr_timing), "DwmGetCompositionTimingInfo 调用失败");
        return DwmSnapshot {
            enabled: MetricValue::Measured(true),
            refresh_hz: MetricValue::failed(Some(hr_timing), "DWM 计时读取失败"),
            refresh_count: err.clone(),
            frames_dropped: err.clone(),
            frames_missed: err.clone(),
            frames_late: err,
        };
    }
    let refresh_hz = if timing.rateRefresh.uiDenominator > 0 {
        MetricValue::Measured(
            f64::from(timing.rateRefresh.uiNumerator) / f64::from(timing.rateRefresh.uiDenominator),
        )
    } else {
        MetricValue::unsupported("DWM 未提供有效刷新率分母")
    };
    DwmSnapshot {
        enabled: MetricValue::Measured(true),
        refresh_hz,
        refresh_count: MetricValue::Measured(timing.cRefresh),
        frames_dropped: MetricValue::Measured(timing.cFramesDropped),
        frames_missed: MetricValue::Measured(timing.cFramesMissed),
        frames_late: MetricValue::Measured(timing.cFramesLate),
    }
}

/// 计算 DWM 起止计数增量，并合并实测 `DwmFlush` 耗时与失败计数。
pub fn diff_dwm(
    start: &DwmSnapshot,
    end: &DwmSnapshot,
    dwm_flush_ms: MetricValue<f64>,
    flush_failures: u32,
) -> DwmCompositionSummary {
    DwmCompositionSummary {
        enabled: end.enabled.clone(),
        refresh_hz: end.refresh_hz.clone(),
        refresh_delta: sub_metric_u64(&start.refresh_count, &end.refresh_count),
        frames_dropped_delta: sub_metric_u64(&start.frames_dropped, &end.frames_dropped),
        frames_missed_delta: sub_metric_u64(&start.frames_missed, &end.frames_missed),
        frames_late_delta: sub_metric_u64(&start.frames_late, &end.frames_late),
        dwm_flush_ms,
        flush_failures,
    }
}

/// 对单调无符号 DWM 指标做饱和差值，任一端非实测时诚实透传状态。
fn sub_metric_u64(start: &MetricValue<u64>, end: &MetricValue<u64>) -> MetricValue<u64> {
    match (start.measured(), end.measured()) {
        (Some(&a), Some(&b)) => MetricValue::Measured(b.saturating_sub(a)),
        _ => end.clone(),
    }
}
