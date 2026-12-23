//! Rust 后端与多开核心库统一结构化落盘日志入口：自动脱敏用户路径并写入 `logs/` 滚动日志。

use super::bundle_export::sanitize_windows_user_paths;
use super::log_writer::{ClientLogRecord, append_logs_to_dir};
use crate::pet_model_staging::now_utc_iso;
use std::path::{Path, PathBuf};
use std::sync::OnceLock;

static LOGS_DIR: OnceLock<PathBuf> = OnceLock::new();

/// 初始化后端日志目录并接管 `crates/multi-launch` 核心库日志出口。
pub(crate) fn init(logs_dir: PathBuf) {
    let _ = LOGS_DIR.set(logs_dir);
    zaiji_multi_launch::install_log_sink(emit);
}

/// 在 Tauri 窗口初始化之前提前接管核心库日志出口，回退使用默认本地应用日志目录。
pub(crate) fn install_early_sink() {
    zaiji_multi_launch::install_log_sink(emit);
}

fn resolve_target_dir() -> Option<PathBuf> {
    if let Some(dir) = LOGS_DIR.get() {
        return Some(dir.clone());
    }
    std::env::var_os("LOCALAPPDATA")
        .map(PathBuf::from)
        .map(|root| root.join("com.zaiji.desktop").join("logs"))
}

/// 将脱敏后的后端结构化日志写入指定日志目录。
pub(crate) fn write_record_to_dir(
    logs_dir: &Path,
    level: &'static str,
    category: &'static str,
    message: &str,
) {
    let sanitized = sanitize_windows_user_paths(message);
    let entry = ClientLogRecord {
        timestamp: now_utc_iso(),
        level: level.to_owned(),
        category: category.to_owned(),
        code: None,
        message: sanitized,
        retryable: None,
        context: None,
        breadcrumbs: None,
    };
    let _ = append_logs_to_dir(logs_dir, &[entry]);
}

/// 记录一条后端结构化日志并写入 JSONL；`ERROR` 级别同步刷入 `error-YYYY-MM-DD.log`。
pub(crate) fn emit(level: &'static str, category: &'static str, message: &str) {
    #[cfg(debug_assertions)]
    eprintln!(
        "[{level}] [{category}] {}",
        sanitize_windows_user_paths(message)
    );

    let Some(logs_dir) = resolve_target_dir() else {
        return;
    };
    write_record_to_dir(&logs_dir, level, category, message);
}

/// 记录后端一般流程节点信息。
pub(crate) fn info(category: &'static str, message: &str) {
    emit("INFO", category, message);
}

/// 记录后端可降级处理的告警。
pub(crate) fn warn(category: &'static str, message: &str) {
    emit("WARN", category, message);
}

/// 记录后端错误并同步落盘独立错误文件。
pub(crate) fn error(category: &'static str, message: &str) {
    emit("ERROR", category, message);
}
