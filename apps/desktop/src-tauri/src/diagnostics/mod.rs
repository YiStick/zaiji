//! 全仓诊断日志落盘、打开日志目录与导出脱敏诊断包 Tauri 命令入口。

pub(crate) mod backend_log;
pub(crate) mod bundle_export;
pub(crate) mod log_retention;
pub(crate) mod log_writer;

#[cfg(test)]
mod diagnostics_tests;

use crate::protocol_utils::{is_forbidden_ancestor_reparse, is_symlink_or_reparse};
use bundle_export::build_diagnostic_zip;
use log_writer::{ClientLogRecord, append_logs_to_dir, extract_date_key};
use std::fs;
use std::path::{Component, Path, PathBuf};
use std::process::Command;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Manager};

/// 解析 `%LOCALAPPDATA%/com.zaiji.desktop/logs/`（Tauri `app_local_data_dir/logs`）目录。
pub(crate) fn resolve_logs_dir<R: tauri::Runtime>(app: &AppHandle<R>) -> Result<PathBuf, String> {
    app.path()
        .app_local_data_dir()
        .map(|root| root.join("logs"))
        .map_err(|err| format!("无法解析本地日志目录：{err}"))
}

/// 批量追加前端与工作线程结构化日志，遇到 ERROR 自动同步刷入独立错误日志。
#[tauri::command]
pub(crate) async fn append_client_logs(
    app: AppHandle,
    entries: Vec<ClientLogRecord>,
) -> Result<usize, String> {
    let logs_dir = resolve_logs_dir(&app)?;
    tauri::async_runtime::spawn_blocking(move || append_logs_to_dir(&logs_dir, &entries))
        .await
        .map_err(|err| format!("日志写入任务中止：{err}"))?
}

/// 确保日志目录存在并在系统文件管理器中打开。
#[tauri::command]
pub(crate) fn open_logs_directory(app: AppHandle) -> Result<String, String> {
    let logs_dir = resolve_logs_dir(&app)?;
    fs::create_dir_all(&logs_dir).map_err(|err| format!("初始化日志目录失败：{err}"))?;
    Command::new("explorer.exe")
        .arg(&logs_dir)
        .spawn()
        .map_err(|err| format!("打开日志目录失败：{err}"))?;
    Ok(logs_dir.to_string_lossy().into_owned())
}

/// 校验诊断包自定义导出目标：必须为无 UNC/重解析点（含全祖先链）/系统目录的绝对 `.zip` 路径。
pub(crate) fn validate_diagnostic_destination(raw: &str) -> Result<PathBuf, String> {
    if raw.chars().any(char::is_control) {
        return Err("诊断包目标路径包含非法控制字符。".into());
    }
    if raw.starts_with(r"\\") || raw.starts_with("//") {
        return Err("诊断包目标路径不支持网络 UNC 或设备前缀路径。".into());
    }
    let path = PathBuf::from(raw.replace('/', r"\"));
    if !path.is_absolute()
        || path
            .components()
            .any(|part| matches!(part, Component::ParentDir | Component::CurDir))
    {
        return Err("诊断包目标路径必须为无上级跳转的绝对路径。".into());
    }
    let is_zip = path
        .extension()
        .and_then(|e| e.to_str())
        .is_some_and(|e| e.eq_ignore_ascii_case("zip"));
    if !is_zip {
        return Err("诊断包目标文件必须以 .zip 结尾。".into());
    }
    if let Ok(meta) = fs::symlink_metadata(&path)
        && (is_symlink_or_reparse(&meta) || meta.is_dir())
    {
        return Err("诊断包目标路径不能是目录或链接。".into());
    }
    let parent = path
        .parent()
        .filter(|p| !p.as_os_str().is_empty())
        .ok_or("诊断包目标路径缺少父目录。")?;
    let mut nearest_existing: Option<PathBuf> = None;
    for ancestor in parent.ancestors() {
        let s = ancestor.to_string_lossy();
        if s.trim_end_matches(['\\', '/']).len() <= 3 {
            break;
        }
        if let Ok(meta) = fs::symlink_metadata(ancestor) {
            if is_forbidden_ancestor_reparse(ancestor, &meta) || !meta.is_dir() {
                return Err("诊断包目标祖先路径不能包含符号链接、联接或非目录。".into());
            }
            if nearest_existing.is_none() {
                nearest_existing = Some(ancestor.to_path_buf());
            }
        }
    }
    let check_path = if let Some(existing) = nearest_existing {
        let canon = fs::canonicalize(&existing).map_err(|_| "诊断包目标父目录不可访问。")?;
        let tail = path.strip_prefix(&existing).unwrap_or(Path::new(""));
        canon.join(tail)
    } else {
        path.clone()
    };
    let lower = check_path
        .to_string_lossy()
        .trim_start_matches(r"\\?\")
        .replace('/', r"\")
        .to_ascii_lowercase();
    for env_key in ["SystemRoot", "WINDIR", "ProgramFiles", "ProgramFiles(x86)"] {
        if let Some(sys) = std::env::var_os(env_key) {
            let prefix = Path::new(&sys)
                .to_string_lossy()
                .trim_end_matches(['\\', '/'])
                .replace('/', r"\")
                .to_ascii_lowercase();
            if !prefix.is_empty() && (lower == prefix || lower.starts_with(&format!("{prefix}\\")))
            {
                return Err("禁止将诊断包导出到系统受保护目录。".into());
            }
        }
    }
    Ok(path)
}

/// 聚合脱敏后的最近滚动日志、`error` 日志与环境摘要导出为 `.zip` 诊断包。
#[tauri::command]
pub(crate) async fn export_diagnostic_bundle(
    app: AppHandle,
    destination: String,
) -> Result<String, String> {
    let logs_dir = resolve_logs_dir(&app)?;
    let version = app.package_info().version.to_string();
    let dest_trimmed = destination.trim().to_owned();
    let target_zip = if dest_trimmed.is_empty() {
        let base = app
            .path()
            .download_dir()
            .or_else(|_| app.path().app_local_data_dir())
            .map_err(|err| format!("无法定位诊断包默认导出目录：{err}"))?;
        let secs = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or(Duration::ZERO)
            .as_secs();
        let date = extract_date_key("");
        base.join(format!("zaiji-diagnostics-{date}-{secs}.zip"))
    } else {
        validate_diagnostic_destination(&dest_trimmed)?
    };

    let saved = tauri::async_runtime::spawn_blocking(move || {
        build_diagnostic_zip(&logs_dir, &target_zip, &version)
    })
    .await
    .map_err(|err| format!("导出诊断包任务中止：{err}"))??;

    Ok(saved.to_string_lossy().into_owned())
}
