// 账号快照 JSON 导出目录配置、原子落盘保存与资源管理器定位的 Tauri 原生命令入口。
#[path = "snapshot_export_codec.rs"]
mod codec;
#[path = "snapshot_export_io.rs"]
mod io;

use crate::{
    lineup_export_fs::{
        display_path, read_custom_export_dir, validate_export_dir, write_custom_export_dir,
    },
    pet_model_path_check::{ApprovedDirSet, path_key},
};
use serde::{Deserialize, Serialize};
use std::{
    os::windows::process::CommandExt,
    path::{Path, PathBuf},
    process::Command,
};
use tauri::{AppHandle, Manager};
use tauri_plugin_dialog::DialogExt;

// 自定义快照导出目录配置与默认导出子目录名称。
const EXPORT_DIR_CONFIG_REL: &str = "settings/snapshot-export-dir.json";
const DEFAULT_EXPORT_SUBDIR: &str = "崽记快照导出";
static APPROVED_EXPORT_DIRS: ApprovedDirSet = ApprovedDirSet::new();

/// 返回给前端的当前快照导出目录信息（camelCase 契约）。
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct SnapshotExportDirInfo {
    // 当前实际生效的导出目录绝对路径。
    pub path: String,
    // 当前是否为用户自定义导出目录。
    pub is_custom: bool,
    // 系统默认快照导出目录绝对路径。
    pub default_path: String,
}

/// 返回给前端的单次快照 JSON 落盘结果（camelCase 契约）。
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct SnapshotExportResult {
    // 实际写入的快照文件完整绝对路径。
    pub file_path: String,
    // 实际写入的文件名（遇重名时含递增编号，如 `name (1).json`）。
    pub file_name: String,
    // 实际写入的 UTF-8 字节数。
    pub bytes: usize,
}

/// 解析默认快照导出目录：优先下载目录，其次文档/桌面目录，最后回退应用本地数据目录。
fn default_export_dir<R: tauri::Runtime>(app: &AppHandle<R>) -> Result<PathBuf, String> {
    if let Ok(dir) = app.path().download_dir() {
        return Ok(dir.join(DEFAULT_EXPORT_SUBDIR));
    }
    if let Ok(dir) = app.path().document_dir() {
        return Ok(dir.join(DEFAULT_EXPORT_SUBDIR));
    }
    if let Ok(dir) = app.path().desktop_dir() {
        return Ok(dir.join(DEFAULT_EXPORT_SUBDIR));
    }
    app.path()
        .app_local_data_dir()
        .map(|root| root.join("snapshot-exports"))
        .map_err(|error| format!("无法定位默认快照导出目录：{error}"))
}

/// 获取快照导出目录配置文件路径 `app_data_dir()/settings/snapshot-export-dir.json`。
fn export_dir_config_path<R: tauri::Runtime>(app: &AppHandle<R>) -> Result<PathBuf, String> {
    app.path()
        .app_data_dir()
        .map(|root| root.join(EXPORT_DIR_CONFIG_REL))
        .map_err(|error| format!("无法定位快照导出目录配置文件：{error}"))
}

/// 解析当前生效的快照导出目录、默认目录与自定义标记（配置缺失或无效时回退默认目录）。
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

/// 构造返回给前端的目录信息对象。
fn build_dir_info(current: &Path, default_dir: &Path, is_custom: bool) -> SnapshotExportDirInfo {
    SnapshotExportDirInfo {
        path: display_path(current),
        is_custom,
        default_path: display_path(default_dir),
    }
}

/// Tauri 命令：异步查询当前生效的账号快照导出目录、自定义状态与默认目录路径。
#[tauri::command]
pub(crate) async fn get_snapshot_export_dir(
    app: AppHandle,
) -> Result<SnapshotExportDirInfo, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let (current_dir, default_dir, is_custom) = resolve_current_export_dir(&app)?;
        Ok(build_dir_info(&current_dir, &default_dir, is_custom))
    })
    .await
    .map_err(|error| format!("读取快照导出目录任务异常：{error}"))?
}

/// Tauri 命令：弹出原生文件夹选择器选取并持久化快照导出目录；用户取消返回 None。
#[tauri::command]
pub(crate) async fn pick_snapshot_export_dir(
    app: AppHandle,
) -> Result<Option<SnapshotExportDirInfo>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let (current_dir, default_dir, _) = resolve_current_export_dir(&app)?;
        let config_path = export_dir_config_path(&app)?;
        let initial = io::resolve_dialog_initial_dir(&current_dir);
        let mut builder = app.dialog().file().set_title("选择账号快照导出目录");
        if let Some(dir) = initial {
            builder = builder.set_directory(dir);
        }
        let Some(file_path) = builder.blocking_pick_folder() else {
            return Ok(None);
        };
        let chosen_dir = file_path
            .into_path()
            .map_err(|error| format!("无法读取所选目录路径：{error}"))?;
        validate_export_dir(&chosen_dir)?;
        APPROVED_EXPORT_DIRS.approve(&chosen_dir);
        let is_custom = path_key(&chosen_dir) != path_key(&default_dir);
        write_custom_export_dir(&config_path, is_custom.then_some(chosen_dir.as_path()))?;
        Ok(Some(build_dir_info(&chosen_dir, &default_dir, is_custom)))
    })
    .await
    .map_err(|error| format!("快照导出目录选择任务异常中止：{error}"))?
}

/// Tauri 命令：清除自定义快照导出目录配置并恢复系统默认导出目录。
#[tauri::command]
pub(crate) async fn reset_snapshot_export_dir(
    app: AppHandle,
) -> Result<SnapshotExportDirInfo, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let default_dir = default_export_dir(&app)?;
        let config_path = export_dir_config_path(&app)?;
        write_custom_export_dir(&config_path, None)?;
        Ok(build_dir_info(&default_dir, &default_dir, false))
    })
    .await
    .map_err(|error| format!("恢复默认快照导出目录任务异常：{error}"))?
}

/// Tauri 命令：异步校验并原子写入快照 JSON，遇重名自动递增编号绝不静默覆盖。
#[tauri::command]
pub(crate) async fn save_snapshot_export_json(
    app: AppHandle,
    file_name: String,
    content: String,
    directory: Option<String>,
) -> Result<SnapshotExportResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let (current_dir, default_dir, _) = resolve_current_export_dir(&app)?;
        let export_dir = match directory
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
        {
            Some(raw_dir) => {
                let candidate = PathBuf::from(raw_dir);
                validate_export_dir(&candidate)?;
                if !APPROVED_EXPORT_DIRS.is_allowed(&candidate, &[&current_dir, &default_dir]) {
                    return Err("快照导出目录须先通过系统目录选择器确认，已拒绝未授权路径。".into());
                }
                candidate
            }
            None => current_dir,
        };
        let (file_path, actual_name, bytes) =
            io::persist_snapshot_json(&export_dir, &file_name, &content)?;
        Ok(SnapshotExportResult {
            file_path,
            file_name: actual_name,
            bytes,
        })
    })
    .await
    .map_err(|error| format!("保存快照 JSON 文件任务异常：{error}"))?
}

/// Tauri 命令：在 Windows 资源管理器中高亮选中已导出的 `.json` 快照文件。
#[tauri::command]
pub(crate) async fn reveal_exported_snapshot(app: AppHandle, path: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let (current_dir, default_dir, _) = resolve_current_export_dir(&app)?;
        let allowed = vec![current_dir, default_dir];
        let recorded = io::recorded_exported_dir_keys();
        let verified =
            io::validate_reveal_json_path(&PathBuf::from(path.trim()), &allowed, &recorded)?;
        let (win_dir, explorer) = crate::win_security::resolve_verified_explorer_exe()?;
        Command::new(explorer)
            .current_dir(win_dir)
            .raw_arg(format!("/select,\"{verified}\""))
            .spawn()
            .map_err(|error| format!("无法打开快照文件所在位置：{error}"))?;
        Ok(())
    })
    .await
    .map_err(|error| format!("定位快照文件任务异常：{error}"))?
}

#[cfg(test)]
#[path = "snapshot_export_tests.rs"]
mod tests;
