//! 目录句柄重解析云标签核验、零改 DACL 的多硬链接预检（防锁死外部源文件）、只读位剥离与子项句柄锁权。

use super::{
    handle_id::{
        PIN_DIR_ACCESS, SHARE_ALL, SHARE_READ_WRITE, nt_open_reparse, read_handle_info,
        read_standard_link_info, verify_handle_parent,
    },
    open::{
        ExpectedNodeKind, SecurityOpenOutcome, SecurityOpenSpec, open_verified_for_security,
        write_psd_to_handle,
    },
    priv_guard::{acquire_rescue_privileges, with_scoped_restore_privilege},
    token_sid::ParsedProtectedSd,
};
use crate::protocol_utils::is_cloud_reparse_tag;
use std::{fs, io::ErrorKind, mem::size_of, os::windows::io::AsRawHandle, path::Path};
use windows_sys::Win32::{
    Foundation::ERROR_ACCESS_DENIED,
    Storage::FileSystem::{
        BY_HANDLE_FILE_INFORMATION, DELETE, FILE_ATTRIBUTE_DIRECTORY, FILE_ATTRIBUTE_NORMAL,
        FILE_ATTRIBUTE_READONLY, FILE_ATTRIBUTE_REPARSE_POINT, FILE_ATTRIBUTE_TAG_INFO,
        FILE_BASIC_INFO, FILE_READ_ATTRIBUTES, FILE_WRITE_ATTRIBUTES, FileAttributeTagInfo,
        FileBasicInfo, GetFileInformationByHandleEx, SetFileInformationByHandle,
    },
};

/// 直接在已打开的 `FILE_OPEN_REPARSE_POINT` 句柄上核验目录属性与重解析标签（`allow_cloud_tag` 仅放行 OneDrive 云标签）。
pub(super) fn verify_dir_handle_attrs(
    file: &fs::File,
    allow_cloud_tag: bool,
    path: &Path,
) -> Result<BY_HANDLE_FILE_INFORMATION, String> {
    let info = read_handle_info(file, path)?;
    if (info.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY) == 0 {
        return Err(format!("目标节点不是目录：{}", path.display()));
    }
    if (info.dwFileAttributes & FILE_ATTRIBUTE_REPARSE_POINT) != 0 {
        if !allow_cloud_tag {
            return Err(format!("受保护目录句柄包含重解析点：{}", path.display()));
        }
        // SAFETY: `FILE_ATTRIBUTE_TAG_INFO` 为纯数值 POD 结构，直接从同一句柄读取重解析标签避免路径二次竞态。
        let tag_ok = unsafe {
            let mut ti: FILE_ATTRIBUTE_TAG_INFO = std::mem::zeroed();
            let sz = size_of::<FILE_ATTRIBUTE_TAG_INFO>() as u32;
            GetFileInformationByHandleEx(
                file.as_raw_handle(),
                FileAttributeTagInfo,
                (&raw mut ti).cast(),
                sz,
            ) != 0
                && is_cloud_reparse_tag(ti.ReparseTag)
        };
        if !tag_ok {
            return Err(format!("目录包含受禁符号链接或联接：{}", path.display()));
        }
    }
    Ok(info)
}

/// 打开目录锚定句柄：当请求 `SHARE_READ_WRITE` 时优先附带 `FILE_LIST_DIRECTORY` 激活内核防重命名共享锁，空 DACL 时回退属性读。
pub(super) fn open_dir_pin_rescuing(
    path: &Path,
    elevated: bool,
    share: u32,
) -> std::io::Result<fs::File> {
    let primary = if share == SHARE_READ_WRITE {
        PIN_DIR_ACCESS
    } else {
        FILE_READ_ATTRIBUTES
    };
    nt_open_reparse(path, primary, share).or_else(|e| {
        if e.raw_os_error() == Some(ERROR_ACCESS_DENIED as i32) {
            let _g = elevated.then(acquire_rescue_privileges);
            nt_open_reparse(path, primary, share)
                .or_else(|_| nt_open_reparse(path, FILE_READ_ATTRIBUTES, share))
        } else {
            Err(e)
        }
    })
}

/// 锁权前探测普通文件硬链接数：若遇 `0-ACE` 空 DACL 拒绝属性读取，借已锁父目录 `FILE_DELETE_CHILD` 打开 `DELETE` 句柄零改 DACL 查询 `FileStandardInfo`。
pub(super) fn precheck_file_links(
    path: &Path,
    elevated: bool,
    expected_parent_final: &[u16],
) -> Result<Option<u32>, String> {
    match open_dir_pin_rescuing(path, elevated, SHARE_ALL) {
        Ok(h) => {
            verify_handle_parent(&h, expected_parent_final, path)?;
            let info = read_handle_info(&h, path)?;
            if (info.dwFileAttributes & FILE_ATTRIBUTE_REPARSE_POINT) != 0 {
                return Err(format!("受保护子文件被替换为重解析点：{}", path.display()));
            }
            Ok(Some(info.nNumberOfLinks))
        }
        Err(e) if e.kind() == ErrorKind::NotFound => Ok(Some(0)),
        Err(e) if e.raw_os_error() == Some(ERROR_ACCESS_DENIED as i32) => {
            if let Ok(del_h) = nt_open_reparse(path, DELETE, SHARE_ALL) {
                verify_handle_parent(&del_h, expected_parent_final, path)?;
                if let Some((false, links)) = read_standard_link_info(&del_h) {
                    return Ok(Some(links));
                }
            }
            Ok(None)
        }
        Err(e) => Err(format!("读取子文件链接数失败（{}）：{e}", path.display())),
    }
}

/// 在同一经父目录、精确形态与单链接核验的 `FILE_OPEN_REPARSE_POINT` 句柄上施加受保护安全描述符，并返回锁权后硬链接数。
pub(super) fn apply_child_security_by_handle(
    path: &Path,
    psd: &ParsedProtectedSd,
    elevated: bool,
    kind: ExpectedNodeKind,
    expected_parent_final: &[u16],
) -> Result<Option<u32>, String> {
    let spec = SecurityOpenSpec {
        psd,
        elevated,
        share: SHARE_ALL,
        expected_pin: None,
        expected_parent: expected_parent_final,
        kind,
    };
    let handle = match open_verified_for_security(path, &spec)? {
        SecurityOpenOutcome::Opened(h) => h,
        SecurityOpenOutcome::Missing => return Ok(None),
        SecurityOpenOutcome::MultiHardlink => return Ok(Some(2)),
    };
    write_psd_to_handle(&handle, psd, path)?;
    let attr_h = nt_open_reparse(path, FILE_READ_ATTRIBUTES, SHARE_ALL)
        .map_err(|e| format!("锁权后核验子项属性失败（{}）：{e}", path.display()))?;
    verify_handle_parent(&attr_h, expected_parent_final, path)?;
    let post_info = read_handle_info(&attr_h, path)?;
    if kind != ExpectedNodeKind::ReparseShell
        && (post_info.dwFileAttributes & FILE_ATTRIBUTE_REPARSE_POINT) != 0
    {
        return Err(format!("受保护子项被替换为重解析点：{}", path.display()));
    }
    Ok(Some(post_info.nNumberOfLinks))
}

/// 在可选核验真实父目录归属的前提下，经 `FILE_OPEN_REPARSE_POINT` 句柄剥离单节点外壳自身的 `FILE_ATTRIBUTE_READONLY`。
pub(super) fn clear_node_readonly_verified(
    path: &Path,
    raw_attrs: u32,
    elevated: bool,
    expected_parent: Option<&[u16]>,
) {
    if (raw_attrs & FILE_ATTRIBUTE_READONLY) == 0 {
        return;
    }
    let open_res = nt_open_reparse(path, FILE_WRITE_ATTRIBUTES, SHARE_ALL).or_else(|e| {
        if elevated && e.raw_os_error() == Some(ERROR_ACCESS_DENIED as i32) {
            with_scoped_restore_privilege(|| {
                nt_open_reparse(path, FILE_WRITE_ATTRIBUTES, SHARE_ALL)
            })
        } else {
            Err(e)
        }
    });
    let Ok(handle) = open_res else { return };
    if expected_parent.is_some_and(|pf| verify_handle_parent(&handle, pf, path).is_err()) {
        return;
    }
    let stripped = raw_attrs & !FILE_ATTRIBUTE_READONLY;
    let target_attrs = if stripped == 0 {
        FILE_ATTRIBUTE_NORMAL
    } else {
        stripped
    };
    let basic = FILE_BASIC_INFO {
        CreationTime: 0,
        LastAccessTime: 0,
        LastWriteTime: 0,
        ChangeTime: 0,
        FileAttributes: target_attrs,
    };
    // SAFETY: `handle` 已核验父目录归属且带 `FILE_OPEN_REPARSE_POINT`，`basic` 大小对齐匹配 `FileBasicInfo`。
    unsafe {
        let _ = SetFileInformationByHandle(
            handle.as_raw_handle(),
            FileBasicInfo,
            (&raw const basic).cast(),
            size_of::<FILE_BASIC_INFO>() as u32,
        );
    }
}

/// 经 `FILE_OPEN_REPARSE_POINT` 句柄剥离节点外壳自身的 `FILE_ATTRIBUTE_READONLY`（不穿透重解析目标）。
///
/// - 参数：`path` 为待剥离只读位的本地节点路径；`raw_attrs` 为 `symlink_metadata` 读取的原始 Win32 属性掩码。
#[allow(dead_code)]
pub(crate) fn clear_node_readonly_by_handle(path: &Path, raw_attrs: u32) {
    clear_node_readonly_verified(path, raw_attrs, false, None);
}
