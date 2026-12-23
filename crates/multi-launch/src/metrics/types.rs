//! 性能指标核心契约：诚实区分真实零值、未读取、不支持与读取失败，并提供分位数与阈值门禁结构。

use serde::{Deserialize, Serialize};

/// 诚实指标容器：严格区分真实零值 `Measured(0)` 与未读取、环境不支持、读取失败。
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "status", content = "data", rename_all = "snake_case")]
pub enum MetricValue<T> {
    /// 经过真实采样获得的数值（包含合法零值）。
    Measured(T),
    /// 本轮未执行采集（例如主动关闭或阶段未触发）。
    NotRead,
    /// 当前系统或硬件环境不支持（例如无头会话、无硬件 GPU 或旧系统结构）。
    Unsupported { reason: String },
    /// 采集调用返回错误，保留系统错误码与原因而不伪造零值。
    ReadFailed { code: Option<i32>, message: String },
}

impl<T> MetricValue<T> {
    /// 仅当指标为真实采样值时返回引用。
    pub fn measured(&self) -> Option<&T> {
        match self {
            Self::Measured(value) => Some(value),
            _ => None,
        }
    }

    /// 判断是否取得有效实测值。
    pub fn is_measured(&self) -> bool {
        matches!(self, Self::Measured(_))
    }

    /// 对实测值进行纯映射，非实测状态原样透传。
    pub fn map<U>(self, func: impl FnOnce(T) -> U) -> MetricValue<U> {
        match self {
            Self::Measured(value) => MetricValue::Measured(func(value)),
            Self::NotRead => MetricValue::NotRead,
            Self::Unsupported { reason } => MetricValue::Unsupported { reason },
            Self::ReadFailed { code, message } => MetricValue::ReadFailed { code, message },
        }
    }

    /// 快速构造不支持状态。
    pub fn unsupported(reason: impl Into<String>) -> Self {
        Self::Unsupported {
            reason: reason.into(),
        }
    }

    /// 快速构造读取失败状态。
    pub fn failed(code: Option<i32>, message: impl Into<String>) -> Self {
        Self::ReadFailed {
            code,
            message: message.into(),
        }
    }
}

/// 基准运行模式：离线纯模拟与离屏原生 Win32 窗口夹具实测。
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum BenchMode {
    /// 零实机、零真实窗口，基于虚拟时钟与多屏 DPI 数学模型离线压测。
    Offline,
    /// 仅创建同进程离屏 `Fixture` 原生窗口进行 Win32 实测，绝不触碰任何游戏进程。
    Win32Fixture,
}

impl BenchMode {
    /// 返回模式对应的稳定字符串标识。
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Offline => "offline",
            Self::Win32Fixture => "win32-fixture",
        }
    }
}

/// 时延或误差分布统计，均以毫秒或像素等实测单位表示。
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Percentiles {
    /// 参与统计的有效样本数量。
    pub count: usize,
    /// 最小值、P50、P95、P99、最大值与算术均值。
    pub min: f64,
    pub p50: f64,
    pub p95: f64,
    pub p99: f64,
    pub max: f64,
    pub mean: f64,
}

/// 门禁单项与总体判定等级。
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "UPPERCASE")]
pub enum MetricVerdict {
    Pass,
    Warn,
    Fail,
}

/// 单项性能指标与阈值基线的对照结果。
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct ThresholdCheck {
    /// 指标标识、单位及当前实测值（缺失时显式为空）。
    pub name: String,
    pub unit: String,
    pub actual: Option<f64>,
    /// 阈值上限或下限及其比较方向说明。
    pub limit: f64,
    pub verdict: MetricVerdict,
    pub detail: String,
}

/// 离线与离屏 Win32 基准共用的可序列化阈值配置，对应 `baselines/default-thresholds.json`。
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct BaselineThresholds {
    /// 规则协议版本。
    pub schema_version: u32,
    /// 几何精度硬约束：最大位置/尺寸像素误差、零误判率下限、重叠面积比上限与成功率下限。
    pub max_abs_pos_err_px: i32,
    pub max_abs_size_err_px: i32,
    pub min_zero_false_positive_rate: f64,
    pub max_overlap_area_ratio: f64,
    pub min_success_rate: f64,
    /// 离线模式时延与资源上限（毫秒 / 字节 / 句柄增量）。
    pub offline: ModeThresholds,
    /// Win32 离屏夹具模式时延与资源上限。
    pub win32_fixture: ModeThresholds,
}

/// 单个运行模式下的时延、CPU、内存与句柄回归阈值。
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct ModeThresholds {
    /// 冷/热端到端编排 P95 时延上限（毫秒）。
    pub max_cold_e2e_p95_ms: f64,
    pub max_hot_e2e_p95_ms: f64,
    /// 批量排版 P95 时延上限（毫秒）与最低吞吐（窗口/秒）。
    pub max_batch_layout_p95_ms: f64,
    pub min_batch_layout_throughput_wps: f64,
    /// 稳态工作集与私有内存增量上限（MiB）。
    pub max_working_set_delta_mib: f64,
    pub max_private_bytes_delta_mib: f64,
    /// 基准前后内核句柄、GDI 与 USER 对象净增量上限（防泄漏）。
    pub max_kernel_handle_delta: i64,
    pub max_gdi_object_delta: i64,
    pub max_user_object_delta: i64,
}
