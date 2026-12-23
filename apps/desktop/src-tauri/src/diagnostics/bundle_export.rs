//! 脱敏诊断包 `.zip` 聚合导出实现（含最近滚动日志、错误日志与环境摘要）。

use super::log_writer::lock_log_io;
use crate::protocol_utils::is_symlink_or_reparse;
use serde_json::json;
use std::fs::{self, File};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use zip::CompressionMethod;
use zip::write::{SimpleFileOptions, ZipWriter};

const BACKSLASH: char = 92 as char;
const LF_CHAR: char = 10 as char;
const CR_CHAR: char = 13 as char;
/// 单次诊断包允许打包的日志文件总字节上限（50 MiB），防止内存耗尽。
const MAX_BUNDLE_READ_BYTES: u64 = 50 * 1024 * 1024;

/// 按指定路径分隔符（`\` 或 `/`）对用户目录段执行大小写无关脱敏替换（兼容 JSON 转义双反斜杠 `\\`）。
fn redact_users_segment(raw: &str, sep: char) -> String {
    let needle = format!("users{sep}");
    let separators = [BACKSLASH, '/', '"', '\'', ' ', LF_CHAR, CR_CHAR];

    let mut out = String::with_capacity(raw.len());
    let mut rest = raw;
    while let Some(idx) = rest.to_ascii_lowercase().find(&needle) {
        out.push_str(&rest[..idx]);
        let after_users = &rest[idx + 5..];
        let sep_count = after_users.chars().take_while(|&c| c == sep).count();
        let sep_bytes = sep_count * sep.len_utf8();
        out.push_str("Users");
        out.push_str(&after_users[..sep_bytes]);
        out.push_str("<REDACTED>");
        let after = &after_users[sep_bytes..];
        if let Some(next_sep) = after.find(separators) {
            rest = &after[next_sep..];
        } else {
            rest = "";
        }
    }
    out.push_str(rest);
    out
}

/// 对日志文本中的 Windows 与正斜杠用户名路径段做二次脱敏保底（防泄露本机账户名）。
pub(crate) fn sanitize_windows_user_paths(raw: &str) -> String {
    let backslash_redacted = redact_users_segment(raw, BACKSLASH);
    redact_users_segment(&backslash_redacted, '/')
}

/// 将日志目录内的 `.jsonl` / `.log` 文件及脱敏环境摘要打包为 `.zip` 诊断包。
pub(crate) fn build_diagnostic_zip(
    logs_dir: &Path,
    destination_zip: &Path,
    app_version: &str,
) -> Result<PathBuf, String> {
    if let Ok(meta) = fs::symlink_metadata(destination_zip)
        && (is_symlink_or_reparse(&meta) || meta.is_dir())
    {
        return Err("诊断包目标路径不能是目录或链接。".into());
    }
    if let Some(parent) = destination_zip.parent()
        && !parent.as_os_str().is_empty()
    {
        fs::create_dir_all(parent).map_err(|err| format!("创建诊断包目标目录失败：{err}"))?;
    }

    let _io_guard = lock_log_io();
    let zip_file =
        File::create(destination_zip).map_err(|err| format!("创建诊断压缩包失败：{err}"))?;
    let mut zip = ZipWriter::new(zip_file);
    let opts = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);

    let exported_secs = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or(Duration::ZERO)
        .as_secs();
    let env_summary = json!({
        "appVersion": app_version,
        "os": std::env::consts::OS,
        "arch": std::env::consts::ARCH,
        "exportedEpochSecs": exported_secs,
    });
    zip.start_file("environment.json", opts)
        .map_err(|err| format!("写入环境摘要条目失败：{err}"))?;
    zip.write_all(
        serde_json::to_string_pretty(&env_summary)
            .unwrap_or_else(|_| "{}".into())
            .as_bytes(),
    )
    .map_err(|err| format!("写入环境摘要字节失败：{err}"))?;

    if let Ok(dir_meta) = fs::symlink_metadata(logs_dir)
        && dir_meta.is_dir()
        && !is_symlink_or_reparse(&dir_meta)
        && let Ok(entries) = fs::read_dir(logs_dir)
    {
        let mut log_paths: Vec<PathBuf> = entries
            .flatten()
            .map(|e| e.path())
            .filter(|p| {
                fs::symlink_metadata(p)
                    .is_ok_and(|meta| meta.is_file() && !is_symlink_or_reparse(&meta))
                    && p.file_name()
                        .and_then(|n| n.to_str())
                        .is_some_and(|n| n.ends_with(".jsonl") || n.ends_with(".log"))
            })
            .collect();
        log_paths.sort();

        let mut total_read = 0_u64;
        for path in log_paths {
            let Some(file_name) = path.file_name().and_then(|n| n.to_str()) else {
                continue;
            };
            let Ok(meta) = fs::symlink_metadata(&path) else {
                continue;
            };
            if is_symlink_or_reparse(&meta)
                || !meta.is_file()
                || total_read.saturating_add(meta.len()) > MAX_BUNDLE_READ_BYTES
            {
                continue;
            }
            let Ok(text) = fs::read_to_string(&path) else {
                continue;
            };
            total_read = total_read.saturating_add(meta.len());
            let sanitized = sanitize_windows_user_paths(&text);
            zip.start_file(format!("logs/{file_name}"), opts)
                .map_err(|err| format!("添加日志压缩条目失败：{err}"))?;
            zip.write_all(sanitized.as_bytes())
                .map_err(|err| format!("写入日志压缩数据失败：{err}"))?;
        }
    }

    zip.finish()
        .map_err(|err| format!("完成诊断压缩包封尾失败：{err}"))?;
    Ok(destination_zip.to_path_buf())
}
