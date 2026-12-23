// 创建阶段只记录数字；逐窗持久身份登记继续原顺序，不复用可变账号占用信息。
use serde::Serialize;

#[derive(Default, Serialize)]
pub struct AccountPhases {
    // 账号实时占用核验、环境准备、隔离目录/版本/初值、系统创建及账号身份落盘耗时。
    pub account_check_ms: f64,
    pub environment_ms: f64,
    pub instance_prepare_ms: f64,
    pub spawn_ms: f64,
    pub account_commit_ms: f64,
}
#[derive(Default, Serialize)]
pub struct LaunchPhases {
    // 只使用原生单调时钟；锁竞争计入对应阶段，失败调用不伪造完成报告。
    pub registry_read_ms: f64,
    pub prepare_ms: f64,
    pub instance_spawn_ms: f64,
    pub identity_ms: f64,
    pub registry_write_ms: f64,
    pub total_ms: f64,
    pub account: Option<AccountPhases>,
}
#[derive(Serialize)]
pub struct CreationPhases {
    // slot仅代表本批输入顺序，没有实例标识、PID或账号信息。
    pub slot: usize,
    pub phases: LaunchPhases,
}
