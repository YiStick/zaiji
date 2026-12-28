// 攻略一图流 PNG 导出目录配置、原子落盘保存与资源管理器定位的 Tauri 原生命令入口。
use crate::{
    lineup_export_codec::{decode_validated_png_base64, sanitize_png_file_name},
    lineup_export_fs::{
        display_path, read_custom_export_dir, validate_export_dir, validate_reveal_png_path,
        write_custom_export_dir, write_unique_png_atomic,
    },
    pet_model_path_check::path_key,
};
use serde::{Deserialize, Serialize};
use std::{fs, os::windows::process::CommandExt, path::PathBuf, process::Command};
use tauri::{AppHandle, Manager, WebviewWindow};
use tauri_plugin_dialog::DialogExt;

/// 自定义导出目录配置文件名（位于 `app_config_dir()/lineup-export-dir.json`）。
const EXPORT_DIR_CONFIG_FILE: &str = "lineup-export-dir.json";

/// 返回给前端的当前攻略一图流保存目录信息（camelCase 契约）。
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct LineupExportDir {
    /// 当前实际生效的保存目录绝对路径。
    pub dir: String,
    /// 当前是否为用户自定义目录。
    pub is_custom: bool,
}

/// 解析默认导出目录：优先系统下载目录，其次图片目录，最后回退应用本地数据目录 `exports`。
fn default_export_dir<R: tauri::Runtime>(app: &AppHandle<R>) -> Result<PathBuf, String> {
    if let Ok(dir) = app.path().download_dir() {
        return Ok(dir);
    }
    if let Ok(dir) = app.path().picture_dir() {
        return Ok(dir);
    }
    app.path()
        .app_local_data_dir()
        .map(|root| root.join("exports"))
        .map_err(|error| format!("无法定位默认攻略导出目录：{error}"))
}

/// 获取导出目录配置文件路径 `app_config_dir()/lineup-export-dir.json`。
fn export_dir_config_path<R: tauri::Runtime>(app: &AppHandle<R>) -> Result<PathBuf, String> {
    app.path()
        .app_config_dir()
        .map(|root| root.join(EXPORT_DIR_CONFIG_FILE))
        .map_err(|error| format!("无法定位导出目录配置文件：{error}"))
}

/// 解析当前生效的导出目录及自定义标记（自动兼容配置缺失与默认目录回退）。
fn resolve_current_export_dir<R: tauri::Runtime>(
    app: &AppHandle<R>,
) -> Result<(PathBuf, PathBuf, bool), String> {
    let default_dir = default_export_dir(app)?;
    let config_path = export_dir_config_path(app)?;
    let custom = read_custom_export_dir(&config_path).unwrap_or(None);
    match custom {
        Some(custom_dir) if path_key(&custom_dir) != path_key(&default_dir) => {
            Ok((custom_dir, default_dir, true))
        }
        _ => Ok((default_dir.clone(), default_dir, false)),
    }
}

/// Tauri 命令：查询当前生效的攻略一图流保存目录及是否为自定义目录（仅允许主工作台窗口调用）。
#[tauri::command]
pub(crate) fn get_lineup_export_dir(
    window: WebviewWindow,
    app: AppHandle,
) -> Result<LineupExportDir, String> {
    crate::window_acl::require_main_window(&window)?;
    let (current_dir, _, is_custom) = resolve_current_export_dir(&app)?;
    Ok(LineupExportDir {
        dir: display_path(&current_dir),
        is_custom,
    })
}

/// Tauri 命令：打开系统原生目录选择弹框选取自定义保存目录并持久化；取消返回 None。
#[tauri::command]
pub(crate) async fn pick_lineup_export_dir(
    window: WebviewWindow,
    app: AppHandle,
) -> Result<Option<LineupExportDir>, String> {
    crate::window_acl::require_main_window(&window)?;
    let (current_dir, default_dir, _) = resolve_current_export_dir(&app)?;
    let config_path = export_dir_config_path(&app)?;
    let initial = current_dir.is_dir().then_some(current_dir);
    let app_clone = app.clone();
    let picked = tauri::async_runtime::spawn_blocking(move || {
        let mut builder = app_clone
            .dialog()
            .file()
            .set_title("选择攻略一图流 PNG 保存目录");
        if let Some(dir) = initial {
            builder = builder.set_directory(dir);
        }
        match builder.blocking_pick_folder() {
            Some(file_path) => file_path
                .into_path()
                .map(Some)
                .map_err(|error| format!("无法读取所选目录路径：{error}")),
            None => Ok(None),
        }
    })
    .await
    .map_err(|error| format!("目录选择窗口异常中止：{error}"))??;
    let Some(chosen_dir) = picked else {
        return Ok(None);
    };
    validate_export_dir(&chosen_dir)?;
    let is_custom = path_key(&chosen_dir) != path_key(&default_dir);
    write_custom_export_dir(&config_path, is_custom.then_some(chosen_dir.as_path()))?;
    Ok(Some(LineupExportDir {
        dir: display_path(&chosen_dir),
        is_custom,
    }))
}

/// Tauri 命令：清除自定义保存目录并恢复系统默认下载目录。
#[tauri::command]
pub(crate) fn reset_lineup_export_dir(
    window: WebviewWindow,
    app: AppHandle,
) -> Result<LineupExportDir, String> {
    crate::window_acl::require_main_window(&window)?;
    let default_dir = default_export_dir(&app)?;
    let config_path = export_dir_config_path(&app)?;
    write_custom_export_dir(&config_path, None)?;
    Ok(LineupExportDir {
        dir: display_path(&default_dir),
        is_custom: false,
    })
}

/// Tauri 命令：安全校验并原子保存一图流 PNG，遇重名递增编号，返回完整保存路径。
#[tauri::command]
pub(crate) async fn save_lineup_export_png(
    window: WebviewWindow,
    app: AppHandle,
    file_name: String,
    data_base64: String,
) -> Result<String, String> {
    crate::window_acl::require_main_window(&window)?;
    let (export_dir, _, _) = resolve_current_export_dir(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        let clean_name = sanitize_png_file_name(&file_name);
        let png_bytes = decode_validated_png_base64(&data_base64)?;
        let saved_path = write_unique_png_atomic(&export_dir, &clean_name, &png_bytes)?;
        let final_path = fs::canonicalize(&saved_path).unwrap_or(saved_path);
        Ok(display_path(&final_path))
    })
    .await
    .map_err(|error| format!("保存攻略一图流任务异常：{error}"))?
}

/// Tauri 命令：在 Windows 资源管理器中高亮定位刚刚导出的 PNG 文件。
#[tauri::command]
pub(crate) fn reveal_exported_file(
    window: WebviewWindow,
    app: AppHandle,
    path: String,
) -> Result<(), String> {
    crate::window_acl::require_main_window(&window)?;
    let (current_dir, default_dir, _) = resolve_current_export_dir(&app)?;
    let allowed = vec![current_dir, default_dir];
    let verified = validate_reveal_png_path(&PathBuf::from(path.trim()), &allowed)?;
    let (win_dir, explorer) = crate::win_security::resolve_verified_explorer_exe()?;
    Command::new(explorer)
        .current_dir(win_dir)
        .raw_arg(format!("/select,\"{verified}\""))
        .spawn()
        .map_err(|error| format!("无法打开文件所在位置：{error}"))?;
    Ok(())
}

#[cfg(test)]
#[path = "lineup_export_tests.rs"]
mod tests;
