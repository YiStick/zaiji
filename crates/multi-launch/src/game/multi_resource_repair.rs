// 修复旧实例的资源联接；游戏运行中不得迁移已存在的缓存目录。
use crate::{
    multi_resources::{needs_sync, sync_resources},
    storage::reparse_guard::{ensure_plain_marker_file, has_plain_file, is_forbidden_reparse},
};
use std::{fs, path::Path};

// 先检查所有属于本工具的旧实例，再根据进程状态决定是否修复。
fn repair_with(
    root: &Path,
    game_running: impl FnOnce() -> Result<bool, String>,
) -> Result<(), String> {
    let parent = root.join(".pinganchong-instances");
    if !parent.exists() {
        return Ok(());
    }
    let metadata = fs::symlink_metadata(&parent).map_err(|error| error.to_string())?;
    if is_forbidden_reparse(&parent, &metadata) || !metadata.is_dir() {
        return Err("实例根目录异常，已停止处理。".into());
    }
    let mut pending = Vec::new();
    let mut requires_changes = false;
    for entry in fs::read_dir(&parent).map_err(|error| error.to_string())? {
        let entry = entry.map_err(|error| error.to_string())?;
        let id = entry.file_name().to_string_lossy().into_owned();
        if crate::multi_launch::validate_id(&id).is_err() {
            continue;
        }
        let instance = entry.path();
        let metadata = fs::symlink_metadata(&instance).map_err(|error| error.to_string())?;
        if is_forbidden_reparse(&instance, &metadata) || !metadata.is_dir() {
            return Err("实例目录异常，已停止处理。".into());
        }
        if !has_plain_file(&instance.join(".pinganchong-ready"))
            || has_plain_file(&instance.join(".resource-links-v2"))
        {
            continue;
        }
        requires_changes |= needs_sync(root, &instance)?;
        pending.push(instance);
    }
    if requires_changes && game_running()? {
        return Err("旧实例需要修复资源链接，请先关闭所有阴阳师窗口再启动。".into());
    }
    for instance in pending {
        sync_resources(root, &instance)?;
        ensure_plain_marker_file(&instance.join(".resource-links-v2"), ".resource-links-v2")?;
    }
    Ok(())
}

// 使用系统进程列表验证游戏是否全部退出。
pub fn repair_existing(root: &Path) -> Result<(), String> {
    repair_with(
        root,
        crate::multi_process_snapshot::has_running_game_clients,
    )
}

#[cfg(test)]
#[path = "multi_resource_repair_tests.rs"]
mod tests;
