//! 纯 Rust 多开核心六维度性能指标与离线/Win32 基准评估体系。

pub mod dwm_win32;
pub mod dxgi_win32;
pub mod fixture_bench;
pub mod fixture_round;
pub mod geometry;
pub mod gpu_win32;
pub mod latency;
pub mod offline_fixtures;
pub mod offline_grid;
pub mod offline_machines;
pub mod offline_resize;
pub mod offline_sim;
pub mod process_agg;
pub mod process_cpu_agg;
pub mod process_handles;
pub mod process_sampler;
pub mod process_win32;
pub mod report;
pub mod report_format;
pub mod stats;
pub mod thresholds;
pub mod types;

pub use dwm_win32::DwmCompositionSummary;
pub use dxgi_win32::{GpuAdapterInfo, enumerate_dxgi_adapters};
pub use fixture_bench::run_win32_fixture_benchmark;
pub use geometry::{GeometryAccumulator, GeometryAccuracyReport, ObservedRect, PlannedRect};
pub use gpu_win32::{GpuProbe, GpuSummary};
pub use latency::{LatencyCollector, LatencySuiteReport};
pub use offline_sim::run_offline_benchmark;
pub use process_agg::{HandleSummary, MemorySummary, summarize_handles, summarize_memory};
pub use process_cpu_agg::{CpuSummary, summarize_cpu};
pub use process_handles::HandleSnapshot;
pub use process_sampler::SteadySampler;
pub use process_win32::{
    CpuSnapshot, MemorySnapshot, ProcessSample, logical_processor_count, sample_current_process,
    sample_verified_process,
};
pub use report::{BenchmarkReport, EnvironmentInfo, load_thresholds, write_report};
pub use report_format::format_summary;
pub use stats::{bytes_to_mib, compute_percentiles, throughput_per_sec};
pub use thresholds::evaluate_thresholds;
pub use types::{
    BaselineThresholds, BenchMode, MetricValue, MetricVerdict, ModeThresholds, Percentiles,
    ThresholdCheck,
};

#[cfg(test)]
#[path = "metrics_tests.rs"]
mod tests;
