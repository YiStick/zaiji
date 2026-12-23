//! GPU 显存起止/峰值/增量与 DWM 合成区间探针（无 GPU/无头环境诚实降级）。

use crate::metrics::{
    dwm_win32::{DwmCompositionSummary, DwmSnapshot, diff_dwm, sample_dwm},
    dxgi_win32::{GpuAdapterInfo, enumerate_dxgi_adapters, primary_hardware_local_vram},
    stats::signed_delta_u64,
    types::MetricValue,
};
use serde::{Deserialize, Serialize};

/// GPU 适配器、显存起止/峰值/增量与 DWM 合成汇总报告。
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct GpuSummary {
    pub adapters: MetricValue<Vec<GpuAdapterInfo>>,
    pub hardware_adapter_count: usize,
    pub software_adapter_count: usize,
    pub local_vram_start_bytes: MetricValue<u64>,
    pub local_vram_end_bytes: MetricValue<u64>,
    pub local_vram_peak_bytes: MetricValue<u64>,
    pub local_vram_delta_bytes: MetricValue<i64>,
    pub dwm: DwmCompositionSummary,
}

/// GPU 与 DWM 区间探针：记录基准起止与中途峰值，不创建图形设备上下文。
pub struct GpuProbe {
    start_adapters: MetricValue<Vec<GpuAdapterInfo>>,
    start_vram: MetricValue<u64>,
    peak_vram: MetricValue<u64>,
    start_dwm: DwmSnapshot,
}

impl GpuProbe {
    /// 开始采集 GPU 显存与 DWM 合成基线。
    pub fn begin() -> Self {
        let start_adapters = enumerate_dxgi_adapters();
        let start_vram = primary_hardware_local_vram(&start_adapters);
        Self {
            start_adapters,
            peak_vram: start_vram.clone(),
            start_vram,
            start_dwm: sample_dwm(),
        }
    }

    /// 在基准中途刷新硬件显存峰值。
    pub fn sample_peak(&mut self) {
        let current = primary_hardware_local_vram(&enumerate_dxgi_adapters());
        if let Some(&bytes) = current.measured() {
            self.peak_vram = match self.peak_vram.measured() {
                Some(&prev) => MetricValue::Measured(prev.max(bytes)),
                None => MetricValue::Measured(bytes),
            };
        }
    }

    /// 结束采集并输出完整 GPU 与 DWM 汇总；`dwm_flush_ms` 由调用方传入实测或 `NotRead`。
    pub fn finish(self, dwm_flush_ms: MetricValue<f64>, flush_failures: u32) -> GpuSummary {
        let end_adapters = enumerate_dxgi_adapters();
        let end_vram = primary_hardware_local_vram(&end_adapters);
        let peak_vram = match (self.peak_vram.measured(), end_vram.measured()) {
            (Some(&peak), Some(&end)) => MetricValue::Measured(peak.max(end)),
            (Some(&peak), None) => MetricValue::Measured(peak),
            (None, Some(&end)) => MetricValue::Measured(end),
            (None, None) => self.peak_vram,
        };
        let delta_vram = match (self.start_vram.measured(), end_vram.measured()) {
            (Some(&start), Some(&end)) => MetricValue::Measured(signed_delta_u64(start, end)),
            _ => propagate_vram_status(&end_vram),
        };
        let adapters_report = if end_adapters.is_measured() {
            end_adapters
        } else {
            self.start_adapters
        };
        let (hw_count, sw_count) = adapters_report.measured().map_or((0, 0), |list| {
            let hw = list.iter().filter(|item| !item.is_software).count();
            (hw, list.len().saturating_sub(hw))
        });
        let end_dwm = sample_dwm();
        GpuSummary {
            adapters: adapters_report,
            hardware_adapter_count: hw_count,
            software_adapter_count: sw_count,
            local_vram_start_bytes: self.start_vram,
            local_vram_end_bytes: end_vram,
            local_vram_peak_bytes: peak_vram,
            local_vram_delta_bytes: delta_vram,
            dwm: diff_dwm(&self.start_dwm, &end_dwm, dwm_flush_ms, flush_failures),
        }
    }
}

/// 透传非实测显存状态至增量字段，避免将失败或不支持折叠为零值。
fn propagate_vram_status(metric: &MetricValue<u64>) -> MetricValue<i64> {
    match metric {
        MetricValue::Unsupported { reason } => MetricValue::unsupported(reason.clone()),
        MetricValue::ReadFailed { code, message } => MetricValue::failed(*code, message.clone()),
        _ => MetricValue::NotRead,
    }
}
