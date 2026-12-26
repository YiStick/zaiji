//! 脱敏诊断包 `.zip` 聚合导出实现：持锁仅毫秒级快照原始日志，锁外执行 `O(N)` 脱敏与原子临时文件压缩。

pub(crate) use super::path_redactor::sanitize_windows_user_paths;

use super::log_writer::lock_log_io;
use crate::protocol_utils::{is_forbidden_file_reparse, is_symlink_or_reparse};
use serde_json::json;
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use zip::CompressionMethod;
use zip::write::{SimpleFileOptions, ZipWriter};

/// 单次诊断包允许打包的日志文件总字节上限（50 MiB），防止内存耗尽。
const MAX_BUNDLE_READ_BYTES: u64 = 50 * 1024 * 1024;
static DIAG_TMP_SEQ: AtomicU64 = AtomicU64::new(1);

/// 在 `LOG_WRITE_LOCK` 保护下仅快速读取日志文件快照至内存，立即释放锁以避免压缩期阻塞实时日志落盘。
fn snapshot_raw_logs_quickly(logs_dir: &Path) -> Vec<(String, String)> {
    let _io_guard = lock_log_io();
    let Ok(dir_meta) = fs::symlink_metadata(logs_dir) else {
        return Vec::new();
    };
    if !dir_meta.is_dir() || is_symlink_or_reparse(&dir_meta) {
        return Vec::new();
    }
    let Ok(entries) = fs::read_dir(logs_dir) else {
        return Vec::new();
    };
    let mut log_paths: Vec<PathBuf> = entries
        .flatten()
        .map(|e| e.path())
        .filter(|p| {
            fs::symlink_metadata(p)
                .is_ok_and(|meta| meta.is_file() && !is_forbidden_file_reparse(p, &meta))
                && p.file_name()
                    .and_then(|n| n.to_str())
                    .is_some_and(|n| n.ends_with(".jsonl") || n.ends_with(".log"))
        })
        .collect();
    log_paths.sort();

    let mut snapshots = Vec::with_capacity(log_paths.len());
    let mut total_read = 0_u64;
    for path in log_paths {
        let Some(file_name) = path.file_name().and_then(|n| n.to_str()) else {
            continue;
        };
        let Ok(meta) = fs::symlink_metadata(&path) else {
            continue;
        };
        if is_forbidden_file_reparse(&path, &meta)
            || !meta.is_file()
            || total_read.saturating_add(meta.len()) > MAX_BUNDLE_READ_BYTES
        {
            continue;
        }
        if let Ok(text) = fs::read_to_string(&path) {
            total_read = total_read.saturating_add(meta.len());
            snapshots.push((file_name.to_owned(), text));
        }
    }
    snapshots
}

/// 将日志目录内的 `.jsonl` / `.log` 文件及脱敏环境摘要原子写入目标 `.zip` 诊断包。
pub(crate) fn build_diagnostic_zip(
    logs_dir: &Path,
    destination_zip: &Path,
    app_version: &str,
) -> Result<PathBuf, String> {
    if let Ok(meta) = fs::symlink_metadata(destination_zip)
        && (is_forbidden_file_reparse(destination_zip, &meta) || meta.is_dir())
    {
        return Err("诊断包目标路径不能是目录或链接。".into());
    }
    let parent = destination_zip
        .parent()
        .filter(|p| !p.as_os_str().is_empty())
        .ok_or("诊断包目标路径缺少有效父目录。")?;
    fs::create_dir_all(parent).map_err(|err| format!("创建诊断包目标目录失败：{err}"))?;

    let raw_logs = snapshot_raw_logs_quickly(logs_dir);

    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or(Duration::ZERO);
    let seq = DIAG_TMP_SEQ.fetch_add(1, Ordering::Relaxed);
    let tmp_zip = parent.join(format!(
        ".zaiji-diag-{}-{}-{seq}.zip.tmp",
        std::process::id(),
        now.as_nanos()
    ));
    let zip_file = OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&tmp_zip)
        .map_err(|err| format!("创建诊断临时压缩包失败：{err}"))?;

    let write_res: Result<(), String> = (|| {
        let mut zip = ZipWriter::new(zip_file);
        let opts = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);
        let env_summary = json!({
            "appVersion": app_version,
            "os": std::env::consts::OS,
            "arch": std::env::consts::ARCH,
            "exportedEpochSecs": now.as_secs(),
        });
        zip.start_file("environment.json", opts)
            .map_err(|err| format!("写入环境摘要条目失败：{err}"))?;
        zip.write_all(
            serde_json::to_string_pretty(&env_summary)
                .unwrap_or_else(|_| "{}".into())
                .as_bytes(),
        )
        .map_err(|err| format!("写入环境摘要字节失败：{err}"))?;

        for (file_name, raw_text) in raw_logs {
            let sanitized = sanitize_windows_user_paths(&raw_text);
            zip.start_file(format!("logs/{file_name}"), opts)
                .map_err(|err| format!("添加日志压缩条目失败：{err}"))?;
            zip.write_all(sanitized.as_bytes())
                .map_err(|err| format!("写入日志压缩数据失败：{err}"))?;
        }
        zip.finish()
            .map_err(|err| format!("完成诊断压缩包封尾失败：{err}"))?;
        Ok(())
    })();

    if let Err(err) = write_res {
        let _ = fs::remove_file(&tmp_zip);
        return Err(err);
    }
    if let Ok(meta) = fs::symlink_metadata(destination_zip)
        && (is_forbidden_file_reparse(destination_zip, &meta) || meta.is_dir())
    {
        let _ = fs::remove_file(&tmp_zip);
        return Err("诊断包目标路径被替换为目录或重解析点，已中止落盘。".into());
    }
    if let Err(err) = fs::rename(&tmp_zip, destination_zip) {
        let _ = fs::remove_file(&tmp_zip);
        return Err(format!("提交诊断压缩包失败：{err}"));
    }
    Ok(destination_zip.to_path_buf())
}
