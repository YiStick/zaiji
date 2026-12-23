//! 纯 Rust 多开核心可注入日志出口（零 GUI/Tauri 依赖）。
//! 宿主通过 `install_log_sink` 接入结构化诊断落盘；独立 CLI 或测试未注入时回退 `stderr`。

use std::sync::OnceLock;

/// 宿主注入的结构化日志回调函数签名（`level` 为 `INFO`/`WARN`/`ERROR`，`category` 为业务域）。
pub type LogSink = fn(level: &'static str, category: &'static str, message: &str);

static LOG_SINK: OnceLock<LogSink> = OnceLock::new();

/// 在应用启动阶段一次性注入宿主日志出口；重复调用静默保留首次注入的出口。
pub fn install_log_sink(sink: LogSink) {
    let _ = LOG_SINK.set(sink);
}

/// 按级别与分类输出结构化日志；未注入宿主出口时自动回退标准错误流。
pub(crate) fn emit(level: &'static str, category: &'static str, message: &str) {
    if let Some(sink) = LOG_SINK.get() {
        sink(level, category, message);
    } else {
        eprintln!("[{level}] [{category}] {message}");
    }
}

/// 记录可降级恢复的告警日志。
pub(crate) fn warn(category: &'static str, message: &str) {
    emit("WARN", category, message);
}

/// 记录需要关注的错误日志。
pub(crate) fn error(category: &'static str, message: &str) {
    emit("ERROR", category, message);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn emits_without_panicking_before_or_after_sink() {
        warn("multi", "独立测试告警路径验证");
        error("multi", "独立测试错误路径验证");
    }
}
