// 账号快照 JSON 导出目录配置、原子落盘保存与资源管理器定位的 Tauri 原生命令入口。
#[path = "snapshot_export_codec.rs"]
mod codec;
#[path = "snapshot_export_io.rs"]
mod io;

use crate::{
    lineup_export_fs::{display_path, validate_export_dir, write_custom_export_dir},
    pet_model_path_check::{ApprovedDirSet, path_key},
};
use io::{default_export_dir, export_dir_config_path, resolve_current_export_dir};
use serde::{Deserialize, Serialize};
use std::{
    os::windows::process::CommandExt,
    path::{Path, PathBuf},
    process::Command,
};
use tauri::{AppHandle, WebviewWindow};
use tauri_plugin_dialog::DialogExt;

/// 进程内经系统原生目录选择器显式确认的快照导出目录白名单。
static APPROVED_EXPORT_DIRS: ApprovedDirSet = ApprovedDirSet::new();

/// 返回给前端的当前快照导出目录信息（camelCase 契约）。
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct SnapshotExportDirInfo {
    /// 当前生效导出目录绝对路径。
    pub path: String,
    /// 当前是否为用户自定义导出目录。
    pub is_custom: bool,
    /// 系统默认快照导出目录绝对路径。
    pub default_path: String,
}

/// 返回给前端的单次快照 JSON 落盘结果（camelCase 契约）。
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct SnapshotExportResult {
    /// 实际写入的快照文件完整绝对路径。
    pub file_path: String,
    /// 实际落盘文件名（含重名自动递增后缀）。
    pub file_name: String,
    /// 实际写入的 UTF-8 字节数。
    pub bytes: usize,
}

/// 构造返回给前端的目录信息对象。
fn build_dir_info(current: &Path, default_dir: &Path, is_custom: bool) -> SnapshotExportDirInfo {
    SnapshotExportDirInfo {
        path: display_path(current),
        is_custom,
        default_path: display_path(default_dir),
    }
}

/// 在阻塞工作线程执行快照导出磁盘操作并统一包装线程调度错误。
async fn run_export_blocking<T, F>(label: &'static str, job: F) -> Result<T, String>
where
    T: Send + 'static,
    F: FnOnce() -> Result<T, String> + Send + 'static,
{
    tauri::async_runtime::spawn_blocking(job)
        .await
        .map_err(|error| format!("{label}：{error}"))?
}

/// Tauri 命令：异步查询当前生效的账号快照导出目录、自定义状态与默认目录路径（仅允许主工作台窗口调用）。
#[tauri::command]
pub(crate) async fn get_snapshot_export_dir(
    window: WebviewWindow,
    app: AppHandle,
) -> Result<SnapshotExportDirInfo, String> {
    crate::window_acl::require_main_window(&window)?;
    run_export_blocking("读取快照导出目录任务异常", move || {
        let (current_dir, default_dir, is_custom) = resolve_current_export_dir(&app)?;
        Ok(build_dir_info(&current_dir, &default_dir, is_custom))
    })
    .await
}

/// Tauri 命令：弹出原生文件夹选择器选取并持久化快照导出目录；用户取消返回 None。
#[tauri::command]
pub(crate) async fn pick_snapshot_export_dir(
    window: WebviewWindow,
    app: AppHandle,
) -> Result<Option<SnapshotExportDirInfo>, String> {
    crate::window_acl::require_main_window(&window)?;
    run_export_blocking("快照导出目录选择任务异常中止", move || {
        let (current_dir, default_dir, _) = resolve_current_export_dir(&app)?;
        let config_path = export_dir_config_path(&app)?;
        let mut builder = app.dialog().file().set_title("选择账号快照导出目录");
        if let Some(dir) = io::resolve_dialog_initial_dir(&current_dir) {
            builder = builder.set_directory(dir);
        }
        let Some(file_path) = builder.blocking_pick_folder() else {
            return Ok(None);
        };
        let chosen = file_path
            .into_path()
            .map_err(|e| format!("无法读取所选目录路径：{e}"))?;
        validate_export_dir(&chosen)?;
        APPROVED_EXPORT_DIRS.approve(&chosen);
        let is_custom = path_key(&chosen) != path_key(&default_dir);
        write_custom_export_dir(&config_path, is_custom.then_some(chosen.as_path()))?;
        Ok(Some(build_dir_info(&chosen, &default_dir, is_custom)))
    })
    .await
}

/// Tauri 命令：清除自定义快照导出目录配置并恢复系统默认导出目录。
#[tauri::command]
pub(crate) async fn reset_snapshot_export_dir(
    window: WebviewWindow,
    app: AppHandle,
) -> Result<SnapshotExportDirInfo, String> {
    crate::window_acl::require_main_window(&window)?;
    run_export_blocking("恢复默认快照导出目录任务异常", move || {
        let default_dir = default_export_dir(&app)?;
        write_custom_export_dir(&export_dir_config_path(&app)?, None)?;
        Ok(build_dir_info(&default_dir, &default_dir, false))
    })
    .await
}

/// Tauri 命令：异步校验并原子写入快照 JSON，遇重名自动递增编号绝不静默覆盖。
#[tauri::command]
pub(crate) async fn save_snapshot_export_json(
    window: WebviewWindow,
    app: AppHandle,
    file_name: String,
    content: String,
    directory: Option<String>,
) -> Result<SnapshotExportResult, String> {
    crate::window_acl::require_main_window(&window)?;
    run_export_blocking("保存快照 JSON 文件任务异常", move || {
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
        let (file_path, file_name, bytes) =
            io::persist_snapshot_json(&export_dir, &file_name, &content)?;
        Ok(SnapshotExportResult {
            file_path,
            file_name,
            bytes,
        })
    })
    .await
}

/// Tauri 命令：在 Windows 资源管理器中高亮选中已导出的 `.json` 快照文件。
#[tauri::command]
pub(crate) async fn reveal_exported_snapshot(
    window: WebviewWindow,
    app: AppHandle,
    path: String,
) -> Result<(), String> {
    crate::window_acl::require_main_window(&window)?;
    run_export_blocking("定位快照文件任务异常", move || {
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
}

#[cfg(test)]
#[path = "snapshot_export_tests.rs"]
mod tests;
