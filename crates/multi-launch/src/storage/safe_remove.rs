//! NTFS 重解析点零穿透递归删除器（兼容 OneDrive 云标签与 ReFS 128 位 FileId，持无共享删除句柄防调包）。

use crate::storage::reparse_guard::{
    FILE_ATTRIBUTE_REPARSE_POINT, is_cloud_reparse_tag, read_reparse_tag,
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
        FILE_FLAG_OPEN_REPARSE_POINT, FILE_ID_INFO, FILE_READ_ATTRIBUTES, FILE_SHARE_READ,
        FILE_SHARE_WRITE, FileIdInfo, GetFileInformationByHandle, GetFileInformationByHandleEx,
        OPEN_EXISTING,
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

/// 跨 NTFS / ReFS（128 位 FileId）的目录内核唯一标识，杜绝 `0` 与 `FILE_INVALID_FILE_ID` 哨兵碰撞。
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum DirFileId {
    V128(u64, [u8; 16]),
    V64(u32, u32, u32),
}

/// 优先采纳非全零/非全 `0xFF` 的 128 位 `FILE_ID_INFO`，回退时拒绝 `(0, 0)` 与 `(u32::MAX, u32::MAX)` 哨兵。
pub(crate) fn resolve_non_sentinel_dir_id(
    ext_128: Option<(u64, [u8; 16])>,
    legacy_64: (u32, u32, u32),
) -> Option<DirFileId> {
    if let Some((vol, id)) = ext_128
        && id != [0u8; 16]
        && id != [0xFFu8; 16]
    {
        return Some(DirFileId::V128(vol, id));
    }
    let (vol, high, low) = legacy_64;
    (!((high == 0 && low == 0) || (high == u32::MAX && low == u32::MAX)))
        .then_some(DirFileId::V64(vol, high, low))
}

/// 打开并锁定实体目录句柄（不含 `FILE_SHARE_DELETE`）并返回非哨兵内核目录唯一标识。
#[rustfmt::skip]
fn pin_plain_directory_with_id(path: &Path, is_symlink: bool) -> Result<(OwnedHandle, DirFileId), String> {
    let wide: Vec<u16> = path.as_os_str().encode_wide().chain(Some(0)).collect();
    // SAFETY: wide 以 NUL 结尾，仅以只读属性且不开启 FILE_SHARE_DELETE 打开目标节点自身（不跟随重解析点）。
    let raw = unsafe {
        CreateFileW(
            wide.as_ptr(), FILE_READ_ATTRIBUTES, FILE_SHARE_READ | FILE_SHARE_WRITE,
            std::ptr::null(), OPEN_EXISTING, FILE_FLAG_BACKUP_SEMANTICS | FILE_FLAG_OPEN_REPARSE_POINT, std::ptr::null_mut(),
        )
    };
    if raw == INVALID_HANDLE_VALUE {
        return Err(format!("无法锁定待清理目录 {}：{}", path.display(), io::Error::last_os_error()));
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
        return Err(format!("检测到目录为受禁重解析点，已中止深入：{}", path.display()));
    }
    // SAFETY: FILE_ID_INFO 为纯 POD 结构，缓冲区大小与结构体严格一致并传入有效句柄。
    let mut id_info: FILE_ID_INFO = unsafe { std::mem::zeroed() };
    let ext_ok = unsafe {
        GetFileInformationByHandleEx(handle.as_raw_handle(), FileIdInfo, (&raw mut id_info).cast(), std::mem::size_of::<FILE_ID_INFO>() as u32)
    };
    let ext_128 = (ext_ok != 0).then_some((id_info.VolumeSerialNumber, id_info.FileId.Identifier));
    let id = resolve_non_sentinel_dir_id(ext_128, (info.dwVolumeSerialNumber, info.nFileIndexHigh, info.nFileIndexLow))
        .ok_or_else(|| format!("无法获取待清理目录的非哨兵内核标识：{}", path.display()))?;
    Ok((handle, id))
}

/// 校验目标位于允许父目录严格子树内并全程锁定中间父目录句柄；若子树内中间父目录已缺失则幂等返回 `None`。
#[rustfmt::skip]
fn validate_and_pin_ancestors(
    target: &Path, allowed_parent: &Path,
) -> Result<Option<(PathBuf, Vec<OwnedHandle>)>, String> {
    let (stripped, unit_len) = strip_trailing_separators_wide(target);
    let has_rel = |p: &Path| p.components().any(|c| matches!(c, Component::ParentDir | Component::CurDir));
    if !stripped.is_absolute() || !allowed_parent.is_absolute() || unit_len <= 3 || has_rel(&stripped) || has_rel(allowed_parent) {
        return Err("待清理路径无效或包含非法相对跳转，已拒绝执行。".into());
    }
    let parent_meta = fs::symlink_metadata(allowed_parent).map_err(|e| format!("无法核验清理父目录：{e}"))?;
    let (pinned_parent, parent_id) = pin_plain_directory_with_id(allowed_parent, parent_meta.file_type().is_symlink())?;

    let target_parent = stripped.parent().ok_or_else(|| "待清理目标缺少有效父目录。".to_owned())?;
    let (mut existing, mut missing_ancestor) = (target_parent, false);
    loop {
        match fs::symlink_metadata(existing) {
            Ok(_) => break,
            Err(e) if e.kind() == ErrorKind::NotFound => {
                missing_ancestor = true;
                existing = existing.parent().ok_or_else(|| "待清理目标越出允许目录边界，已拒绝执行。".to_owned())?;
            }
            Err(e) => return Err(format!("无法核验待清理祖先目录 {}：{e}", existing.display())),
        }
    }

    let (mut pinned, mut cursor) = (vec![pinned_parent], existing);
    loop {
        let meta = fs::symlink_metadata(cursor).map_err(|e| format!("无法检查祖先目录 {}：{e}", cursor.display()))?;
        let (handle, dir_id) = pin_plain_directory_with_id(cursor, meta.file_type().is_symlink())?;
        if dir_id == parent_id { break; }
        pinned.push(handle);
        cursor = cursor.parent().ok_or_else(|| "待清理目标越出允许目录边界，已拒绝执行。".to_owned())?;
    }
    Ok((!missing_ancestor).then_some((stripped, pinned)))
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
    let (pinned_dir, _) = pin_plain_directory_with_id(&clean, is_symlink)?;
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

/// 在严格路径边界校验、中间目录句柄钉死与 NTFS 重解析点零穿透保护下安全清理指定子树。
/// `target` 为待清理目录或文件；`allowed_parent` 为必须包含 `target` 的实体祖先目录。
pub fn safe_remove_tree(target: &Path, allowed_parent: &Path) -> Result<(), String> {
    let Some((validated, _pinned_ancestors)) = validate_and_pin_ancestors(target, allowed_parent)?
    else {
        return Ok(());
    };
    remove_node(&validated)
}

#[cfg(test)]
#[path = "safe_remove_tests.rs"]
mod tests;
