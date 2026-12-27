//! 全仓诊断日志落盘、打开日志目录、原生保存框授权与导出脱敏诊断包 Tauri 命令入口。

pub(crate) mod backend_log;
pub(crate) mod bundle_export;
pub(crate) mod dest_guard;
pub(crate) mod log_retention;
pub(crate) mod log_writer;
pub(crate) mod path_redactor;

#[cfg(test)]
mod diagnostics_tests;

pub(crate) use dest_guard::validate_diagnostic_destination;

use crate::win_security::resolve_verified_explorer_exe;
use bundle_export::build_diagnostic_zip;
use dest_guard::{approve_diagnostic_path, ensure_safe_logs_dir, is_diagnostic_path_approved};
use log_writer::{ClientLogRecord, append_logs_to_dir, extract_date_key};
use std::path::PathBuf;
use std::process::Command;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Manager, WebviewWindow};
use tauri_plugin_dialog::DialogExt;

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

/// 确保日志目录安全存在，并通过经校验的 `<WINDIR>\explorer.exe` 绝对路径在资源管理器中打开。
#[tauri::command]
pub(crate) fn open_logs_directory(window: WebviewWindow, app: AppHandle) -> Result<String, String> {
    crate::window_acl::require_main_window(&window)?;
    let logs_dir = resolve_logs_dir(&app)?;
    ensure_safe_logs_dir(&logs_dir)?;
    let (win_dir, explorer) = resolve_verified_explorer_exe()?;
    Command::new(explorer)
        .current_dir(win_dir)
        .arg(&logs_dir)
        .spawn()
        .map_err(|err| format!("打开日志目录失败：{err}"))?;
    Ok(logs_dir.to_string_lossy().into_owned())
}

/// 弹出系统原生保存对话框选取 `.zip` 诊断包输出路径并登记会话级写白名单；用户取消返回 `None`。
#[tauri::command]
pub(crate) async fn pick_diagnostic_export_path(
    window: WebviewWindow,
    app: AppHandle,
) -> Result<Option<String>, String> {
    crate::window_acl::require_main_window(&window)?;
    let secs = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or(Duration::ZERO)
        .as_secs();
    let default_name = format!("zaiji-diagnostics-{}-{secs}.zip", extract_date_key(""));
    let initial = app.path().download_dir().ok().filter(|p| p.is_dir());
    tauri::async_runtime::spawn_blocking(move || {
        let mut builder = app
            .dialog()
            .file()
            .set_title("保存脱敏诊断压缩包")
            .add_filter("ZIP 压缩包", &["zip"])
            .set_file_name(&default_name);
        if let Some(dir) = initial {
            builder = builder.set_directory(dir);
        }
        let Some(picked) = builder.blocking_save_file() else {
            return Ok(None);
        };
        let raw_path = picked
            .into_path()
            .map_err(|err| format!("无法读取所选诊断包路径：{err}"))?;
        let validated = validate_diagnostic_destination(&raw_path.to_string_lossy())?;
        approve_diagnostic_path(&validated);
        Ok(Some(validated.to_string_lossy().into_owned()))
    })
    .await
    .map_err(|err| format!("诊断包保存对话框异常中止：{err}"))?
}

/// 聚合脱敏后的最近滚动日志、`error` 日志与环境摘要导出为 `.zip` 诊断包（自定义路径须经原生保存框授权）。
#[tauri::command]
pub(crate) async fn export_diagnostic_bundle(
    window: WebviewWindow,
    app: AppHandle,
    destination: String,
) -> Result<String, String> {
    crate::window_acl::require_main_window(&window)?;
    let logs_dir = resolve_logs_dir(&app)?;
    let version = app.package_info().version.to_string();
    let dest_trimmed = destination.trim().to_owned();
    let target_zip = if dest_trimmed.is_empty() {
        let base = app
            .path()
            .app_local_data_dir()
            .map(|dir| dir.join("diagnostics"))
            .map_err(|err| format!("无法定位诊断包默认导出目录：{err}"))?;
        let secs = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or(Duration::ZERO)
            .as_secs();
        let default_zip = base.join(format!(
            "zaiji-diagnostics-{}-{secs}.zip",
            extract_date_key("")
        ));
        validate_diagnostic_destination(&default_zip.to_string_lossy())?
    } else {
        let validated = validate_diagnostic_destination(&dest_trimmed)?;
        if !is_diagnostic_path_approved(&validated) {
            return Err(
                "自定义诊断包保存路径须先通过系统原生文件对话框确认，已拒绝未授权写入。".into(),
            );
        }
        validated
    };

    let saved = tauri::async_runtime::spawn_blocking(move || {
        build_diagnostic_zip(&logs_dir, &target_zip, &version)
    })
    .await
    .map_err(|err| format!("导出诊断包任务中止：{err}"))??;
    Ok(saved.to_string_lossy().into_owned())
}
