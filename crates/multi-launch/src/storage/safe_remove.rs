//! NTFS 重解析点零穿透递归删除器（兼容 OneDrive 按需云同步标签，持无共享删除句柄防联接调包）。
//!
//! 遇到任何 NTFS Junction、目录符号链接、文件符号链接或未知重解析点时仅摘除联接外壳并立即返回，
//! 绝不遍历或修改外部目标目录；对合法 OneDrive 云同步目录与云占位文件正常递归清理。

use crate::storage::reparse_guard::{
    FILE_ATTRIBUTE_REPARSE_POINT, is_cloud_reparse_tag, is_forbidden_reparse, read_reparse_tag,
    strip_trailing_separators_wide,
};
use std::{
    fs,
    io::{self, ErrorKind},
    os::windows::{
        ffi::OsStrExt,
        fs::MetadataExt,
        io::{AsRawHandle, FromRawHandle, OwnedHandle},
    },
    path::{Component, Path, PathBuf},
};
use windows_sys::Win32::{
    Foundation::INVALID_HANDLE_VALUE,
    Storage::FileSystem::{
        BY_HANDLE_FILE_INFORMATION, CreateFileW, FILE_FLAG_BACKUP_SEMANTICS,
        FILE_FLAG_OPEN_REPARSE_POINT, FILE_READ_ATTRIBUTES, FILE_SHARE_READ, FILE_SHARE_WRITE,
        GetFileInformationByHandle, OPEN_EXISTING,
    },
};

/// Windows 目录文件属性位（`FILE_ATTRIBUTE_DIRECTORY`）；Rust `is_dir()` 对目录重解析点返回 false。
const FILE_ATTRIBUTE_DIRECTORY: u32 = 0x10;

/// 清除 Windows 只读属性位，避免只读标记阻断合法清理（本库仅面向 Windows，不涉及 Unix 权限位）。
#[allow(clippy::permissions_set_readonly_false)]
fn clear_readonly_if_needed(path: &Path, metadata: &fs::Metadata) {
    let mut permissions = metadata.permissions();
    if permissions.readonly() {
        permissions.set_readonly(false);
        let _ = fs::set_permissions(path, permissions);
    }
}

/// 在递归枚举前打开并锁定目录只读属性句柄（不含 `FILE_SHARE_DELETE`），阻止遍历期外部重命名调包为联接。
fn pin_plain_directory(path: &Path, is_symlink: bool) -> Result<OwnedHandle, String> {
    let wide: Vec<u16> = path.as_os_str().encode_wide().chain(Some(0)).collect();
    // SAFETY: wide 以 NUL 结尾，仅以只读属性且不开启 FILE_SHARE_DELETE 打开目标节点自身（不跟随重解析点）。
    let raw = unsafe {
        CreateFileW(
            wide.as_ptr(),
            FILE_READ_ATTRIBUTES,
            FILE_SHARE_READ | FILE_SHARE_WRITE,
            std::ptr::null(),
            OPEN_EXISTING,
            FILE_FLAG_BACKUP_SEMANTICS | FILE_FLAG_OPEN_REPARSE_POINT,
            std::ptr::null_mut(),
        )
    };
    if raw == INVALID_HANDLE_VALUE {
        return Err(format!(
            "无法锁定待清理目录 {}：{}",
            path.display(),
            io::Error::last_os_error()
        ));
    }
    // SAFETY: raw 为有效新建句柄，交由 OwnedHandle 独占释放。
    let handle = unsafe { OwnedHandle::from_raw_handle(raw) };
    // SAFETY: BY_HANDLE_FILE_INFORMATION 为纯 POD 结构，全零初始化并传入有效句柄。
    let mut info: BY_HANDLE_FILE_INFORMATION = unsafe { std::mem::zeroed() };
    let ok = unsafe { GetFileInformationByHandle(handle.as_raw_handle(), &mut info) };
    if ok == 0 || (info.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY) == 0 {
        return Err(format!("待清理节点已非实体目录：{}", path.display()));
    }
    if (info.dwFileAttributes & FILE_ATTRIBUTE_REPARSE_POINT) != 0
        && (is_symlink || !read_reparse_tag(path).is_some_and(is_cloud_reparse_tag))
    {
        return Err(format!(
            "检测到目录在清理前被替换为重解析点，已中止深入：{}",
            path.display()
        ));
    }
    Ok(handle)
}

/// 校验目标路径位于已规范化的允许父目录严格子树内，且排除空路径与盘符根。
fn validate_boundary(target: &Path, allowed_parent: &Path) -> Result<PathBuf, String> {
    let (stripped, unit_len) = strip_trailing_separators_wide(target);
    if !stripped.is_absolute()
        || unit_len <= 3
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
    let (clean, unit_len) = strip_trailing_separators_wide(path);
    if unit_len <= 3 {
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
    let is_symlink = metadata.file_type().is_symlink();
    let is_cloud =
        is_reparse && !is_symlink && read_reparse_tag(&clean).is_some_and(is_cloud_reparse_tag);
    if is_reparse && !is_cloud {
        // 严禁对联接/符号链接调用 std::fs::set_permissions（在 Windows 上会穿透修改外部目标属性）。
        return if is_dir_attr {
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
    let pinned_dir = pin_plain_directory(&clean, is_symlink)?;
    let entries = fs::read_dir(&clean)
        .map_err(|error| format!("无法遍历目录 {}：{error}", clean.display()))?;
    for entry in entries {
        let entry = entry.map_err(|error| format!("读取目录子项失败：{error}"))?;
        remove_node(&entry.path())?;
    }
    drop(pinned_dir);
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
