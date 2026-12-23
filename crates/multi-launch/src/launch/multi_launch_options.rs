//! 受控进程启动选项：仅作用于本次新建进程，不修改已运行游戏或系统全局调度策略。
use serde::Deserialize;
use windows_sys::Win32::System::Threading::{
    ABOVE_NORMAL_PRIORITY_CLASS, BELOW_NORMAL_PRIORITY_CLASS,
};

/// 受控启动优先级枚举：默认普通优先级，支持启动期临时低优先级削峰及实验性略高优先级，拒绝实时与任意标志位。
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum LaunchPriority {
    /// 启动期临时低于正常调度优先级（`BELOW_NORMAL_PRIORITY_CLASS`），窗口就绪或批次结束自动恢复正常优先级。
    BelowNormal,
    /// 默认系统普通调度优先级。
    #[default]
    Normal,
    /// 实验性略高调度优先级（`ABOVE_NORMAL_PRIORITY_CLASS`）。
    AboveNormal,
}

/// 将已验证的启动优先级映射为 Win32 进程创建优先级标志位。
///
/// 返回值由 `multi_launch_detach` 与进程隔离标志一次性按位合并，
/// 避免多次调用 `Command::creation_flags` 造成标志位互相覆盖。
pub const fn priority_creation_flag(priority: LaunchPriority) -> u32 {
    match priority {
        LaunchPriority::BelowNormal => BELOW_NORMAL_PRIORITY_CLASS,
        LaunchPriority::Normal => 0,
        LaunchPriority::AboveNormal => ABOVE_NORMAL_PRIORITY_CLASS,
    }
}
