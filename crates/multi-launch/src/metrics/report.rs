//! 性能基准总报告模型与 JSON 持久化读写。

use crate::metrics::{
    geometry::GeometryAccuracyReport,
    gpu_win32::GpuSummary,
    latency::LatencySuiteReport,
    process_agg::{HandleSummary, MemorySummary},
    process_cpu_agg::CpuSummary,
    types::{BaselineThresholds, BenchMode, MetricVerdict, ThresholdCheck},
};
use serde::{Deserialize, Serialize};
use std::{fs, path::Path};

/// 基准运行环境摘要（不含任何隐私路径或账号信息）。
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct EnvironmentInfo {
    pub os: String,
    pub arch: String,
    pub logical_cores: u32,
    pub mode: BenchMode,
    pub iterations: usize,
}

/// 六维度综合性能评估报告。
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct BenchmarkReport {
    pub schema_version: u32,
    pub environment: EnvironmentInfo,
    pub cpu_startup: CpuSummary,
    pub cpu_steady: CpuSummary,
    pub memory: MemorySummary,
    pub handles: HandleSummary,
    pub gpu: GpuSummary,
    pub geometry: GeometryAccuracyReport,
    pub latency: LatencySuiteReport,
    pub checks: Vec<ThresholdCheck>,
    pub verdict: MetricVerdict,
}

/// 从 JSON 文件读取阈值基线配置。
pub fn load_thresholds(path: &Path) -> Result<BaselineThresholds, String> {
    let text = fs::read_to_string(path)
        .map_err(|error| format!("读取性能阈值文件 {} 失败：{error}", path.display()))?;
    serde_json::from_str(&text)
        .map_err(|error| format!("解析性能阈值文件 {} 失败：{error}", path.display()))
}

/// 将完整基准报告写出为格式化 JSON 文件。
pub fn write_report(path: &Path, report: &BenchmarkReport) -> Result<(), String> {
    if let Some(parent) = path.parent()
        && !parent.as_os_str().is_empty()
    {
        fs::create_dir_all(parent).map_err(|error| format!("创建报告输出目录失败：{error}"))?;
    }
    let json = serde_json::to_string_pretty(report)
        .map_err(|error| format!("序列化性能报告失败：{error}"))?;
    fs::write(path, json).map_err(|error| format!("写入性能报告失败：{error}"))
}
