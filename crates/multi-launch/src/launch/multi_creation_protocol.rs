// 单次IPC批量创建的请求与只含顺序、数量、时间的结果；实际进程身份仍逐窗持久登记。
use serde::{Deserialize, Serialize};
#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct CreationEntry {
    // 配置标识、可选账号及目标客户区，不保存到性能报告。
    pub id: String,
    pub account_id: Option<String>,
    pub width: i32,
    pub height: i32,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct CreationInput {
    // 本轮准备token与安装目录；逐项调用既有创建和身份登记逻辑。
    pub token: String,
    pub root: String,
    pub entries: Vec<CreationEntry>,
    pub high_dpi: bool,
    pub priority: crate::multi_launch_options::LaunchPriority,
    // 原生组间延迟计入本轮总耗时，取消检查最多间隔20ms。
    pub group_size: usize,
    pub stagger_ms: u64,
}
#[derive(Serialize)]
pub struct CreatedEntry {
    // slot是原输入下标加一，pid仅用于即时关联，前端计时不能保存pid。
    pub slot: usize,
    pub pid: u32,
    pub created: bool,
}
#[derive(Serialize)]
pub struct CreationFailure {
    pub slot: usize,
    pub error: String,
}
#[derive(Default, Serialize)]
pub struct CreationReport {
    // 只包含已登记新进程的创建细分；跳过项不伪造为零成本创建。
    pub launch_phases: Vec<crate::multi_launch_phases::CreationPhases>,
    // 部分创建不能丢失；失败后停止后续创建，已经登记的窗口仍参与初始化。
    pub entries: Vec<CreatedEntry>,
    pub failure: Option<CreationFailure>,
    pub cancelled: bool,
    // 只有首窗应用更新且已关闭才置真；本轮没有新进程进入尺寸初始化。
    pub restart_required: bool,
    pub worker_queue_ms: f64,
    pub operation_ms: f64,
}
#[derive(Clone, Serialize)]
pub struct CreationProgress {
    // 只发顺序和已创建数，用户标题留在前端；不等同于尺寸就绪。
    pub slot: usize,
    pub created: usize,
    // 首窗正在检查、更新或退出时，界面展示实际阶段。
    #[serde(skip_serializing_if = "Option::is_none")]
    pub update: Option<crate::multi_game_update::UpdateStage>,
}
