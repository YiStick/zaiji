//! NTFS 重解析点零穿透递归删除器（兼容 OneDrive 按需云同步标签，对联接与符号链接仅摘外壳）。
//!
//! 遇到任何 NTFS Junction、目录符号链接、文件符号链接或未知重解析点时仅摘除联接外壳并立即返回，
//! 绝不遍历或修改外部目标目录；对合法 OneDrive 云同步目录与云占位文件正常递归清理。

use crate::storage::reparse_guard::{
    FILE_ATTRIBUTE_REPARSE_POINT, is_cloud_reparse_tag, is_forbidden_reparse, read_reparse_tag,
};
use std::{
    fs,
    io::ErrorKind,
    os::windows::fs::MetadataExt,
    path::{Component, Path, PathBuf},
};

/// Windows 目录文件属性位（`FILE_ATTRIBUTE_DIRECTORY`）；Rust `is_dir()` 对目录重解析点返回 false。
const FILE_ATTRIBUTE_DIRECTORY: u32 = 0x10;

/// 剥离路径末尾斜杠与反斜杠，防止带尾斜杠的重解析点被系统解析到外部目标目录。
fn strip_trailing_separators(path: &Path) -> PathBuf {
    let raw = path.to_string_lossy();
    let trimmed = raw.trim_end_matches(['\\', '/']);
    PathBuf::from(trimmed)
}

/// 清除 Windows 只读属性位，避免只读标记阻断合法清理（本库仅面向 Windows，不涉及 Unix 权限位）。
#[allow(clippy::permissions_set_readonly_false)]
fn clear_readonly_if_needed(path: &Path, metadata: &fs::Metadata) {
    let mut permissions = metadata.permissions();
    if permissions.readonly() {
        permissions.set_readonly(false);
        let _ = fs::set_permissions(path, permissions);
    }
}

/// 校验目标路径位于已规范化的允许父目录严格子树内，且排除空路径与盘符根。
fn validate_boundary(target: &Path, allowed_parent: &Path) -> Result<PathBuf, String> {
    let stripped = strip_trailing_separators(target);
    let text = stripped.to_string_lossy();
    if !stripped.is_absolute()
        || text.len() <= 3
        || stripped
            .components()
            .any(|part| matches!(part, Component::ParentDir | Component::CurDir))
    {
        return Err("待清理路径无效或包含非法相对跳转，已拒绝执行。".into());
    }
    let parent_meta = fs::symlink_metadata(allowed_parent)
        .map_err(|error| format!("无法核验清理父目录：{error}"))?;
    if !parent_meta.is_dir() || is_forbidden_reparse(allowed_parent, &parent_meta) {
        return Err("清理父目录不是独立实体目录，已拒绝执行。".into());
    }
    let canonical_parent =
        fs::canonicalize(allowed_parent).map_err(|error| format!("无法规范化父目录：{error}"))?;
    let target_parent = stripped
        .parent()
        .ok_or_else(|| "待清理目标缺少有效父目录。".to_owned())?;
    let canonical_target_parent = fs::canonicalize(target_parent)
        .map_err(|error| format!("无法规范化目标父目录：{error}"))?;
    if !canonical_target_parent.starts_with(&canonical_parent) {
        return Err("待清理目标越出允许目录边界，已拒绝执行。".into());
    }
    Ok(stripped)
}

/// 对已确认在允许边界内的单节点执行重解析点零穿透清理；命中重解析点仅摘外壳立即返回。
fn remove_node(path: &Path) -> Result<(), String> {
    let clean = strip_trailing_separators(path);
    if clean.to_string_lossy().len() <= 3 {
        return Err("拒绝清理盘符根目录。".into());
    }
    let metadata = match fs::symlink_metadata(&clean) {
        Ok(meta) => meta,
        Err(error) if error.kind() == ErrorKind::NotFound => return Ok(()),
        Err(error) => return Err(format!("无法检查待清理节点 {}：{error}", clean.display())),
    };
    let attrs = metadata.file_attributes();
    let is_reparse = (attrs & FILE_ATTRIBUTE_REPARSE_POINT) != 0;
    let is_dir_attr = (attrs & FILE_ATTRIBUTE_DIRECTORY) != 0;
    let is_cloud = is_reparse
        && !metadata.file_type().is_symlink()
        && read_reparse_tag(&clean).is_some_and(is_cloud_reparse_tag);
    if is_reparse && !is_cloud {
        // 严禁对联接/符号链接调用 std::fs::set_permissions（在 Windows 上会穿透修改外部目标属性）。
        return if is_dir_attr {
            // Windows 上 `fs::remove_dir` 底层调用 RemoveDirectoryW，仅摘除目录联接/符号链接外壳。
            fs::remove_dir(&clean)
                .map_err(|error| format!("无法摘除目录联接外壳 {}：{error}", clean.display()))
        } else {
            fs::remove_file(&clean)
                .map_err(|error| format!("无法摘除文件链接 {}：{error}", clean.display()))
        };
    }
    if !is_dir_attr && !metadata.is_dir() {
        clear_readonly_if_needed(&clean, &metadata);
        return fs::remove_file(&clean)
            .map_err(|error| format!("无法删除文件 {}：{error}", clean.display()));
    }
    let entries = fs::read_dir(&clean)
        .map_err(|error| format!("无法遍历目录 {}：{error}", clean.display()))?;
    for entry in entries {
        let entry = entry.map_err(|error| format!("读取目录子项失败：{error}"))?;
        remove_node(&entry.path())?;
    }
    clear_readonly_if_needed(&clean, &metadata);
    fs::remove_dir(&clean).map_err(|error| format!("无法移除空目录 {}：{error}", clean.display()))
}

/// 在严格路径边界校验与 NTFS 重解析点零穿透保护下安全清理指定子树。
/// `target` 为待清理目录或文件；`allowed_parent` 为必须包含 `target` 的实体祖先目录。
pub fn safe_remove_tree(target: &Path, allowed_parent: &Path) -> Result<(), String> {
    let validated = validate_boundary(target, allowed_parent)?;
    remove_node(&validated)
}

#[cfg(test)]
#[path = "safe_remove_tests.rs"]
mod tests;
