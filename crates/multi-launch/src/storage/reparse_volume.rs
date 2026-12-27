//! 系统卷挂载点（`\??\Volume{GUID}\`）内核重解析缓冲鉴别与实例普通标记文件安全落盘辅助。

use super::{FILE_ATTRIBUTE_REPARSE_POINT, is_forbidden_reparse, strip_trailing_separators_wide};
use crate::multi_uuid::validate_uuid_id;
use std::{
    fs,
    io::{ErrorKind, Write},
    os::windows::{
        ffi::OsStrExt,
        fs::{MetadataExt, OpenOptionsExt},
        io::{AsRawHandle, FromRawHandle, OwnedHandle},
    },
    path::Path,
};
use windows_sys::Win32::{
    Foundation::INVALID_HANDLE_VALUE,
    Storage::FileSystem::{
        CreateFileW, FILE_FLAG_BACKUP_SEMANTICS, FILE_FLAG_OPEN_REPARSE_POINT,
        FILE_READ_ATTRIBUTES, FILE_SHARE_DELETE, FILE_SHARE_READ, FILE_SHARE_WRITE, OPEN_EXISTING,
    },
};

const FILE_ATTRIBUTE_DIRECTORY: u32 = 0x10;
const IO_REPARSE_TAG_MOUNT_POINT: u32 = 0xA000_0003;
const FSCTL_GET_REPARSE_POINT: u32 = 0x0009_00A8;
const MAXIMUM_REPARSE_DATA_BUFFER_SIZE: usize = 16_384;

#[link(name = "kernel32")]
// SAFETY: Win32 `kernel32.dll` 标准 `DeviceIoControl` 导出签名，调用约定与微软官方 ABI 完全一致。
unsafe extern "system" {
    fn DeviceIoControl(
        hdevice: *mut core::ffi::c_void,
        dwiocontrolcode: u32,
        lpinbuffer: *const core::ffi::c_void,
        ninbuffersize: u32,
        lpoutbuffer: *mut core::ffi::c_void,
        noutbuffersize: u32,
        lpbytesreturned: *mut u32,
        lpoverlapped: *mut core::ffi::c_void,
    ) -> i32;
}

/// 纯函数校验重解析目标名是否为纯粹的系统卷根挂载点（`\??\Volume{8-4-4-4-12}\`），拒绝任何子目录联接。
pub(crate) fn is_volume_mount_substitute_name(raw: &str) -> bool {
    let trimmed = raw.trim_end_matches('\0');
    let Some(after_prefix) = trimmed
        .strip_prefix(r"\??\")
        .or_else(|| trimmed.strip_prefix(r"\\?\"))
    else {
        return false;
    };
    if !after_prefix
        .get(..7)
        .is_some_and(|prefix| prefix.eq_ignore_ascii_case("Volume{"))
    {
        return false;
    }
    let Some(tail) = after_prefix.get(7..) else {
        return false;
    };
    let Some(guid) = tail.strip_suffix(r"}\").or_else(|| tail.strip_suffix('}')) else {
        return false;
    };
    validate_uuid_id(guid).is_ok()
}

/// 通过只读 `FSCTL_GET_REPARSE_POINT` 读取挂载点重解析缓冲的原始 `SubstituteName`。
pub(crate) fn read_mount_point_substitute_name(path: &Path) -> Option<String> {
    let (clean, unit_len) = strip_trailing_separators_wide(path);
    if unit_len <= 3 {
        return None;
    }
    let wide: Vec<u16> = clean.as_os_str().encode_wide().chain(Some(0)).collect();
    // SAFETY: `wide` 以 NUL 结尾，仅申请只读属性权限并带 `OPEN_REPARSE_POINT` 打开节点自身。
    let raw = unsafe {
        CreateFileW(
            wide.as_ptr(),
            FILE_READ_ATTRIBUTES,
            FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE,
            std::ptr::null(),
            OPEN_EXISTING,
            FILE_FLAG_BACKUP_SEMANTICS | FILE_FLAG_OPEN_REPARSE_POINT,
            std::ptr::null_mut(),
        )
    };
    if raw == INVALID_HANDLE_VALUE {
        return None;
    }
    // SAFETY: `raw` 为新建有效句柄，交由 `OwnedHandle` 独占关闭。
    let handle = unsafe { OwnedHandle::from_raw_handle(raw) };
    let mut buf = vec![0u8; MAXIMUM_REPARSE_DATA_BUFFER_SIZE];
    let mut returned: u32 = 0;
    // SAFETY: 输出缓冲 `buf` 在本次同步控制码调用内独占可写，大小与参数严格一致。
    let ok = unsafe {
        DeviceIoControl(
            handle.as_raw_handle(),
            FSCTL_GET_REPARSE_POINT,
            std::ptr::null(),
            0,
            buf.as_mut_ptr().cast(),
            buf.len() as u32,
            &mut returned,
            std::ptr::null_mut(),
        )
    };
    let total = returned as usize;
    if ok == 0 || total < 16 || total > buf.len() {
        return None;
    }
    let tag = u32::from_le_bytes(buf[0..4].try_into().ok()?);
    if tag != IO_REPARSE_TAG_MOUNT_POINT {
        return None;
    }
    let data_len = usize::from(u16::from_le_bytes(buf[4..6].try_into().ok()?));
    let sub_off = usize::from(u16::from_le_bytes(buf[8..10].try_into().ok()?));
    let sub_len = usize::from(u16::from_le_bytes(buf[10..12].try_into().ok()?));
    let valid_end = (8 + data_len).min(total);
    let start = 16usize.checked_add(sub_off)?;
    let end = start.checked_add(sub_len)?;
    if sub_len == 0 || sub_len % 2 != 0 || end > valid_end {
        return None;
    }
    let utf16: Vec<u16> = buf[start..end]
        .as_chunks::<2>()
        .0
        .iter()
        .map(|&pair| u16::from_le_bytes(pair))
        .collect();
    String::from_utf16(&utf16).ok()
}

/// 判断目录节点是否为 Windows 磁盘管理挂载的真实系统分区卷挂载点（排除任意目录联接 `mklink /J`）。
pub(crate) fn is_volume_mount_point(path: &Path, meta: &fs::Metadata) -> bool {
    let attrs = meta.file_attributes();
    (attrs & FILE_ATTRIBUTE_DIRECTORY) != 0
        && (attrs & FILE_ATTRIBUTE_REPARSE_POINT) != 0
        && read_mount_point_substitute_name(path)
            .is_some_and(|sub| is_volume_mount_substitute_name(&sub))
}

/// 判断路径是否为普通实体目录或真实系统卷挂载点（用于允许挂载独立分区的游戏安装根目录）。
pub(crate) fn is_plain_or_volume_mount_dir(path: &Path) -> bool {
    fs::symlink_metadata(path).is_ok_and(|meta| {
        (meta.is_dir() && !is_forbidden_reparse(path, &meta)) || is_volume_mount_point(path, &meta)
    })
}

/// 核验标记路径为真实普通文件（拒绝目录、符号链接与重解析点伪造）。
pub(crate) fn has_plain_file(path: &Path) -> bool {
    fs::symlink_metadata(path)
        .is_ok_and(|meta| meta.is_file() && !is_forbidden_reparse(path, &meta))
}

/// 安全写入实例标记文件：若存在悬空链接/重解析点仅摘外壳不穿透，再以 `create_new(true)` 独占创建；已存在合法文件时返回 `Ok(false)`。
pub(crate) fn ensure_plain_marker_file(path: &Path, label: &str) -> Result<bool, String> {
    match fs::symlink_metadata(path) {
        Ok(meta) if meta.is_file() && !is_forbidden_reparse(path, &meta) => return Ok(false),
        Ok(meta) if is_forbidden_reparse(path, &meta) => {
            let unlink = if (meta.file_attributes() & FILE_ATTRIBUTE_DIRECTORY) != 0 {
                fs::remove_dir(path)
            } else {
                fs::remove_file(path)
            };
            unlink.map_err(|err| format!("无法清理异常标记链接 {label}：{err}"))?;
        }
        Ok(_) => return Err(format!("实例标记位置存在异常目录 {label}，已停止处理。")),
        Err(err) if err.kind() == ErrorKind::NotFound => {}
        Err(err) => return Err(format!("无法检查实例标记 {label}：{err}")),
    }
    let mut file = fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .custom_flags(FILE_FLAG_OPEN_REPARSE_POINT)
        .open(path)
        .map_err(|err| format!("无法创建实例标记 {label}：{err}"))?;
    file.write_all(b"1")
        .and_then(|_| file.sync_all())
        .map_err(|err| format!("无法写入实例标记 {label}：{err}"))?;
    Ok(true)
}
