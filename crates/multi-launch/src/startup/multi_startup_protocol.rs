// 原生启动任务的显式传输协议，版本只在本轮回传，不写诊断历史。
use crate::{multi_layout::ResizeOutcome, multi_window_resize::ResizeTuning};
use serde::{Deserialize, Serialize};

/// 单窗启动初始化输入；尺寸来自同一持久配置，token缺失时为独立单窗任务。
#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct StartupInput {
    // 稳定窗口标识、物理客户区宽高及固定的本轮尺寸策略。
    pub id: String,
    pub width: i32,
    pub height: i32,
    pub tuning: ResizeTuning,
    // token限定批次许可；placement为可选同屏缓存计划，仍须实测复核。
    pub token: Option<String>,
    // 诊断开关与固定布局版本只属于本轮，不保存身份。
    pub load_sampling: Option<bool>,
    pub asynchronous_movement: Option<bool>,
    // 是否共用尺寸确认等待，以及主窗口观察兜底间隔；仅接受100或500ms。
    pub overlap_placement: Option<bool>,
    pub discovery_interval_ms: Option<u64>,
    // 显式测试仅接受600/750，缺失时沿用750ms标准确认。
    pub confirmation_ms: Option<u64>,
    pub plan_version: Option<String>,
    pub placement: Option<crate::multi_startup_placement::Placement>,
}

/// 全部值为本次原生命令接收后的单调毫秒；不能与JS绝对时刻直接相减。
#[derive(Default, Serialize)]
pub struct StartupTiming {
    // 命令派发、窗口等待、初始化许可及尺寸操作耗时，单位毫秒。
    pub worker_queue_ms: f64,
    pub wait_ms: f64,
    pub queue_ms: f64,
    pub resize_ms: f64,
    // 可见时刻相对命令接收；未出现为空，总耗时包含前述各阶段。
    pub visible_ms: Option<f64>,
    pub total_ms: f64,
}
/// 可见与尺寸结果分开，尺寸失败仍允许前端执行最终排列，不吞掉已经出现的窗口。
#[derive(Serialize)]
pub struct StartupOutcome {
    // 可见事实与可选尺寸结果独立；错误不抹掉已经出现的窗口。
    pub visible: bool,
    pub resize: Option<ResizeOutcome>,
    pub error: Option<String>,
    // 是否发生提前移动；timing仅为本任务数值诊断。
    pub placed: bool,
    pub timing: StartupTiming,
    pub position_trace: Option<crate::multi_startup_trace::PositionTrace>,
    pub resources: crate::multi_startup_resources::ResourceReport,
    pub observation: crate::multi_startup_wait::WaitReport,
    pub plan_version: Option<String>,
}
