//! 客户端与后端统一 JSONL 滚动日志写入器及 ERROR 独立同步刷盘实现（含体积上限、脱敏与节流清理）。

use super::bundle_export::sanitize_windows_user_paths;
pub(crate) use super::log_retention::extract_date_key;
use super::log_retention::{maybe_prune_expired_logs, resolve_rolling_jsonl_path};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::fs::{self, File, OpenOptions};
use std::io::Write;
use std::path::Path;
use std::sync::{Mutex, MutexGuard, OnceLock};

/// 多窗口并发写日志、滚动重命名与诊断打包的串行互斥锁，防止 Windows 文件共享冲突。
static LOG_WRITE_LOCK: OnceLock<Mutex<()>> = OnceLock::new();

const MAX_MESSAGE_CHARS: usize = 2048;
const MAX_CONTEXT_BYTES: usize = 16 * 1024;
const MAX_JSONL_BYTES: u64 = 5 * 1024 * 1024;
const MAX_ERROR_LOG_BYTES: u64 = 10 * 1024 * 1024;

/// 获取全局日志读写互斥锁（供诊断包导出避免与日志滚动重命名并发竞态）。
pub(crate) fn lock_log_io() -> MutexGuard<'static, ()> {
    LOG_WRITE_LOCK
        .get_or_init(|| Mutex::new(()))
        .lock()
        .unwrap_or_else(|e| e.into_inner())
}

/// 前情操作轨迹摘要条目（与前端 `@zaiji/logger` BreadcrumbEntry 对齐）。
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ClientBreadcrumb {
    pub timestamp: String,
    pub level: String,
    pub category: String,
    pub message: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub code: Option<String>,
}

/// 前端批量上报的结构化日志条目契约。
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ClientLogRecord {
    pub timestamp: String,
    pub level: String,
    pub category: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub code: Option<String>,
    pub message: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub retryable: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub context: Option<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub breadcrumbs: Option<Vec<ClientBreadcrumb>>,
}

fn cap_and_sanitize(text: &str, max_chars: usize) -> String {
    let clean = sanitize_windows_user_paths(text);
    if clean.chars().count() <= max_chars {
        return clean;
    }
    let prefix: String = clean.chars().take(max_chars).collect();
    format!("{prefix}...[truncated]")
}

fn sanitize_record(entry: &ClientLogRecord) -> ClientLogRecord {
    let cap = |s: &str, n: usize| s.chars().take(n).collect::<String>();
    let context = entry.context.as_ref().map(|val| {
        let raw = serde_json::to_string(val).unwrap_or_else(|_| "{}".into());
        if raw.len() > MAX_CONTEXT_BYTES {
            Value::String("[context truncated]".into())
        } else {
            let clean = sanitize_windows_user_paths(&raw);
            serde_json::from_str(&clean).unwrap_or(Value::String(clean))
        }
    });
    let breadcrumbs = entry.breadcrumbs.as_ref().map(|items| {
        items
            .iter()
            .take(30)
            .map(|b| ClientBreadcrumb {
                timestamp: cap(&b.timestamp, 40),
                level: cap(&b.level, 16),
                category: cap(&b.category, 32),
                message: cap_and_sanitize(&b.message, 512),
                code: b.code.as_ref().map(|c| cap(c, 64)),
            })
            .collect()
    });
    ClientLogRecord {
        timestamp: cap(&entry.timestamp, 40),
        level: cap(&entry.level, 16),
        category: cap(&entry.category, 32),
        code: entry.code.as_ref().map(|c| cap(c, 64)),
        message: cap_and_sanitize(&entry.message, MAX_MESSAGE_CHARS),
        retryable: entry.retryable,
        context,
        breadcrumbs,
    }
}

/// 将 ERROR 级别记录连同前情轨迹立即同步刷入独立 `error-YYYY-MM-DD.log`（超 10 MiB 轮转）。
fn write_error_sync_file(
    logs_dir: &Path,
    date_key: &str,
    entry: &ClientLogRecord,
) -> Result<(), String> {
    let err_path = logs_dir.join(format!("error-{date_key}.log"));
    if fs::metadata(&err_path).is_ok_and(|m| m.len() >= MAX_ERROR_LOG_BYTES) {
        let rotated = logs_dir.join(format!("error-{date_key}.1.log"));
        let _ = fs::remove_file(&rotated);
        let _ = fs::rename(&err_path, &rotated);
    }
    let mut file = OpenOptions::new()
        .create(true)
        .append(true)
        .open(&err_path)
        .map_err(|err| format!("打开错误日志文件失败：{err}"))?;
    let code_tag = entry.code.as_deref().unwrap_or("UNSPECIFIED");
    writeln!(
        file,
        "[{}] [ERROR] [{}] ({}) {}",
        entry.timestamp, entry.category, code_tag, entry.message
    )
    .map_err(|err| format!("写入错误日志正文失败：{err}"))?;
    if let Some(ctx) = &entry.context {
        writeln!(file, "  context: {ctx}").map_err(|err| format!("写入错误上下文失败：{err}"))?;
    }
    if let Some(crumbs) = &entry.breadcrumbs
        && !crumbs.is_empty()
    {
        writeln!(file, "  breadcrumbs ({}):", crumbs.len())
            .map_err(|err| format!("写入前情轨迹头失败：{err}"))?;
        for c in crumbs.iter().take(30) {
            writeln!(
                file,
                "    - [{}] [{}::{}] {}",
                c.timestamp, c.category, c.level, c.message
            )
            .map_err(|err| format!("写入前情轨迹项失败：{err}"))?;
        }
    }
    file.sync_data()
        .map_err(|err| format!("同步刷新错误日志磁盘缓冲失败：{err}"))
}

/// 批量追加结构化日志至指定日志目录，并在遇到 ERROR 时同步落盘独立错误文件。
pub(crate) fn append_logs_to_dir(
    logs_dir: &Path,
    entries: &[ClientLogRecord],
) -> Result<usize, String> {
    if entries.is_empty() {
        return Ok(0);
    }
    let _write_guard = lock_log_io();
    fs::create_dir_all(logs_dir).map_err(|err| format!("创建日志目录失败：{err}"))?;
    let (mut written, mut current_date, mut current_file, mut current_len, mut rotate_blocked) =
        (0usize, String::new(), None::<File>, 0_u64, false);
    for raw_entry in entries.iter().take(200) {
        let entry = sanitize_record(raw_entry);
        let date_key = extract_date_key(&entry.timestamp);
        let date_changed = date_key != current_date;
        if date_changed {
            rotate_blocked = false;
        }
        let needs_rotate = !rotate_blocked && current_len >= MAX_JSONL_BYTES;
        if date_changed || current_file.is_none() || needs_rotate {
            // 先释放当前打开的文件句柄再执行轮转重命名，避免 Windows 共享锁阻塞。
            drop(current_file.take());
            current_date = date_key.clone();
            let (path, rotated_ok) = resolve_rolling_jsonl_path(logs_dir, &date_key);
            if !rotated_ok {
                rotate_blocked = true;
            }
            current_len = fs::metadata(&path).map_or(0, |m| m.len());
            current_file = Some(
                OpenOptions::new()
                    .create(true)
                    .append(true)
                    .open(path)
                    .map_err(|err| format!("打开滚动日志文件失败：{err}"))?,
            );
        }
        let line =
            serde_json::to_string(&entry).map_err(|err| format!("序列化日志条目失败：{err}"))?;
        if let Some(file) = current_file.as_mut() {
            writeln!(file, "{line}").map_err(|err| format!("追加滚动日志失败：{err}"))?;
            current_len = current_len.saturating_add(line.len() as u64 + 1);
            written += 1;
        }
        if entry.level.eq_ignore_ascii_case("ERROR") {
            write_error_sync_file(logs_dir, &date_key, &entry)?;
        }
    }
    maybe_prune_expired_logs(logs_dir);
    Ok(written)
}
