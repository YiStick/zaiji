//! 日志日期键提取、单文件 5MB 轮转与 7 天 / 50MB 容量裁剪辅助。

use super::dest_guard::ensure_safe_append_target;
use super::log_writer::ClientLogRecord;
use crate::protocol_utils::is_forbidden_file_reparse;
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

/// 单个 JSONL 日志文件体积上限（5 MB）。
const MAX_SINGLE_LOG_BYTES: u64 = 5 * 1024 * 1024;
const MAX_ERROR_LOG_BYTES: u64 = 10 * 1024 * 1024;
/// 日志目录总体积预算上限（50 MB）。
const MAX_TOTAL_LOG_BYTES: u64 = 50 * 1024 * 1024;
/// 日志文件最长保留天数（7 天）。
const MAX_RETENTION_SECS: u64 = 7 * 24 * 3600;

/// Howard Hinnant 无依赖公历天数转 `YYYY-MM-DD`。
pub(crate) fn civil_date_from_days(days_since_epoch: i64) -> String {
    let z = days_since_epoch + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u64;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146_096) / 365;
    let y = (yoe as i64) + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = if m <= 2 { y + 1 } else { y };
    format!("{year:04}-{m:02}-{d:02}")
}

/// 从 ISO-8601 时间戳提取安全日期键 `YYYY-MM-DD`，非法输入回退当前 UTC 日期。
pub(crate) fn extract_date_key(timestamp: &str) -> String {
    let prefix = timestamp.get(0..10).unwrap_or("");
    let valid = prefix.len() == 10
        && prefix.as_bytes()[4] == b'-'
        && prefix.as_bytes()[7] == b'-'
        && prefix
            .bytes()
            .enumerate()
            .all(|(idx, b)| idx == 4 || idx == 7 || b.is_ascii_digit());
    if valid {
        return prefix.to_owned();
    }
    let days = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or(Duration::ZERO)
        .as_secs()
        / 86_400;
    civil_date_from_days(days as i64)
}

/// 解析当日主滚动日志文件；若已超 5 MB 则先将主文件改名为暂存名，确认不被外部锁死后再轮转 `.1`～`.9`，
/// 返回 `(主文件路径, 是否仍可正常轮转)`，避免改名失败时覆写或丢失既有历史归档。
pub(crate) fn resolve_rolling_jsonl_path(logs_dir: &Path, date_key: &str) -> (PathBuf, bool) {
    let primary = logs_dir.join(format!("zaiji-{date_key}.jsonl"));
    let over_limit = fs::metadata(&primary)
        .map(|meta| meta.len() >= MAX_SINGLE_LOG_BYTES)
        .unwrap_or(false);
    if over_limit {
        let staging = logs_dir.join(format!("zaiji-{date_key}.rotating.jsonl"));
        let _ = fs::remove_file(&staging);
        if fs::rename(&primary, &staging).is_err() {
            return (primary, false);
        }
        for idx in (1..9).rev() {
            let src = logs_dir.join(format!("zaiji-{date_key}.{idx}.jsonl"));
            let dst = logs_dir.join(format!("zaiji-{date_key}.{}.jsonl", idx + 1));
            if src.exists() {
                let _ = fs::rename(&src, &dst);
            }
        }
        let rotated = logs_dir.join(format!("zaiji-{date_key}.1.jsonl"));
        if fs::rename(&staging, &rotated).is_err() {
            let _ = fs::rename(&staging, &primary);
            return (primary, false);
        }
    }
    (primary, true)
}

/// 清理超过 7 天或超出 50 MB 总容量预算的历史滚动日志。
pub(crate) fn prune_expired_logs(logs_dir: &Path, now: SystemTime) {
    let Ok(read_dir) = fs::read_dir(logs_dir) else {
        return;
    };
    let mut files: Vec<(PathBuf, SystemTime, u64)> = read_dir
        .flatten()
        .filter_map(|entry| {
            let path = entry.path();
            let name = path.file_name()?.to_str()?;
            if !(name.ends_with(".jsonl") || name.ends_with(".log")) {
                return None;
            }
            let meta = entry.metadata().ok()?;
            if !meta.is_file() {
                return None;
            }
            let modified = meta.modified().unwrap_or(UNIX_EPOCH);
            Some((path, modified, meta.len()))
        })
        .collect();

    for (path, modified, _) in &files {
        if now
            .duration_since(*modified)
            .unwrap_or(Duration::ZERO)
            .as_secs()
            > MAX_RETENTION_SECS
        {
            let _ = fs::remove_file(path);
        }
    }

    files.retain(|(path, _, _)| path.exists());
    files.sort_by_key(|(_, modified, _)| *modified);
    let mut total: u64 = files.iter().map(|(_, _, len)| *len).sum();
    for (path, _, len) in files {
        if total <= MAX_TOTAL_LOG_BYTES {
            break;
        }
        if fs::remove_file(&path).is_ok() {
            total = total.saturating_sub(len);
        }
    }
}

/// 节流执行过期日志清理（每 300 秒最多扫描一次），避免高频日志写入引发频繁目录遍历。
pub(crate) fn maybe_prune_expired_logs(logs_dir: &Path) {
    use std::sync::atomic::{AtomicU64, Ordering};
    static LAST_PRUNE_EPOCH: AtomicU64 = AtomicU64::new(0);
    let now = SystemTime::now();
    let secs = now.duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs());
    let last = LAST_PRUNE_EPOCH.load(Ordering::Relaxed);
    if secs.saturating_sub(last) >= 300
        && LAST_PRUNE_EPOCH
            .compare_exchange(last, secs, Ordering::AcqRel, Ordering::Relaxed)
            .is_ok()
    {
        prune_expired_logs(logs_dir, now);
    }
}

/// 将 ERROR 级别记录连同前情轨迹立即同步刷入独立 `error-YYYY-MM-DD.log`（超 10 MiB 轮转并防联接穿透）。
pub(crate) fn write_error_sync_file(
    logs_dir: &Path,
    date_key: &str,
    entry: &ClientLogRecord,
) -> Result<(), String> {
    let err_path = logs_dir.join(format!("error-{date_key}.log"));
    ensure_safe_append_target(&err_path)?;
    if fs::metadata(&err_path).is_ok_and(|m| m.len() >= MAX_ERROR_LOG_BYTES) {
        let rotated = logs_dir.join(format!("error-{date_key}.1.log"));
        if fs::symlink_metadata(&rotated)
            .is_ok_and(|m| m.is_file() && !is_forbidden_file_reparse(&rotated, &m))
        {
            let _ = fs::remove_file(&rotated);
        }
        let _ = fs::rename(&err_path, &rotated);
    }
    ensure_safe_append_target(&err_path)?;
    let mut file = OpenOptions::new()
        .create(true)
        .append(true)
        .open(&err_path)
        .map_err(|err| format!("打开错误日志文件失败：{err}"))?;
    let code = entry.code.as_deref().unwrap_or("UNSPECIFIED");
    writeln!(
        file,
        "[{}] [ERROR] [{}] ({code}) {}",
        entry.timestamp, entry.category, entry.message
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
