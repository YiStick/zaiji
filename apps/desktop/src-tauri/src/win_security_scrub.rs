//! 受保护目录防重命名句柄钉死与存量子项（`\\?\` 同构遍历、重解析点、多硬链接零改共享 MFT 摘链、`D:P` 空 DACL）递归清洗。

use super::{
    child::{
        apply_child_security_by_handle, clear_node_readonly_verified, precheck_file_links,
        verify_dir_handle_attrs,
    },
    handle_id::{
        NodeFileId, PIN_DIR_ACCESS, SHARE_ALL, SHARE_READ_WRITE, final_path_key_by_handle,
        nt_open_reparse, read_non_sentinel_node_id, verify_handle_parent,
    },
    open::ExpectedNodeKind,
    priv_guard::with_scoped_restore_privilege,
    token_sid::ParsedProtectedSd,
};
use crate::protocol_utils::is_symlink_or_reparse;
use std::{
    fs,
    io::ErrorKind,
    mem::size_of,
    os::windows::{fs::MetadataExt, io::AsRawHandle},
    path::Path,
};
use windows_sys::Win32::{
    Foundation::ERROR_ACCESS_DENIED,
    Storage::FileSystem::{
        DELETE, FILE_ATTRIBUTE_READONLY, FILE_DISPOSITION_INFO, FILE_DISPOSITION_INFO_EX,
        FILE_WRITE_ATTRIBUTES, FileDispositionInfo, FileDispositionInfoEx,
        SetFileInformationByHandle,
    },
};

const MAX_SCRUB_DEPTH: usize = 8;
const POSIX_IGNORE_RO_DELETE_FLAGS: u32 = 0x0000_0001 | 0x0000_0002 | 0x0000_0010;

/// 优先以 `FileDispositionInfoEx(IGNORE_READONLY)` 零改 MFT 属性/DACL 直接摘链；`preserve_shared_mft` 为真（多硬链接）时严禁回退剥离共享 MFT `READONLY`。
fn unlink_child_by_verified_handle(
    child: &Path,
    attrs: u32,
    elevated: bool,
    dir_final: &[u16],
    preserve_shared_mft: bool,
) -> std::io::Result<()> {
    let open_del = |access: u32| {
        nt_open_reparse(child, access, SHARE_ALL).or_else(|e| {
            if elevated && e.raw_os_error() == Some(ERROR_ACCESS_DENIED as i32) {
                with_scoped_restore_privilege(|| nt_open_reparse(child, access, SHARE_ALL))
            } else {
                Err(e)
            }
        })
    };
    let ex_want = if (attrs & FILE_ATTRIBUTE_READONLY) != 0 {
        DELETE | FILE_WRITE_ATTRIBUTES
    } else {
        DELETE
    };
    let handle = match open_del(ex_want).or_else(|_| open_del(DELETE)) {
        Ok(h) => h,
        Err(e) if e.kind() == ErrorKind::NotFound => return Ok(()),
        Err(e) => return Err(e),
    };
    verify_handle_parent(&handle, dir_final, child).map_err(std::io::Error::other)?;
    let disp_ex = FILE_DISPOSITION_INFO_EX {
        Flags: POSIX_IGNORE_RO_DELETE_FLAGS,
    };
    // SAFETY: `handle` 已核验父目录且带 `FILE_OPEN_REPARSE_POINT`；`FileDispositionInfoEx` 原生忽略只读位直接摘链不改外部硬链接 MFT。
    #[rustfmt::skip]
    let ex_ok = unsafe { SetFileInformationByHandle(handle.as_raw_handle(), FileDispositionInfoEx, (&raw const disp_ex).cast(), size_of::<FILE_DISPOSITION_INFO_EX>() as u32) };
    if ex_ok != 0 {
        return Ok(());
    }
    let ex_err = std::io::Error::last_os_error();
    if preserve_shared_mft {
        return Err(ex_err);
    }
    drop(handle);
    clear_node_readonly_verified(child, attrs, elevated, Some(dir_final));
    let retry = match open_del(DELETE) {
        Ok(h) => h,
        Err(e) if e.kind() == ErrorKind::NotFound => return Ok(()),
        Err(e) => return Err(e),
    };
    verify_handle_parent(&retry, dir_final, child).map_err(std::io::Error::other)?;
    let disp = FILE_DISPOSITION_INFO { DeleteFile: true };
    // SAFETY: `retry` 为单链接重解析点外壳且已重新核验父目录归属，回退标准删除标记。
    #[rustfmt::skip]
    let ok = unsafe { SetFileInformationByHandle(retry.as_raw_handle(), FileDispositionInfo, (&raw const disp).cast(), size_of::<FILE_DISPOSITION_INFO>() as u32) };
    (ok != 0)
        .then_some(())
        .ok_or_else(std::io::Error::last_os_error)
}

/// 以 `PIN_DIR_ACCESS` + `SHARE_READ_WRITE` 钉死 `\\?\` 目录句柄并递归清洗重解析点与多硬链接文件。
pub(super) fn scrub_and_lock_children(
    dir: &Path,
    psd: &ParsedProtectedSd,
    elevated: bool,
    expected_parent_final: &[u16],
    expected_root_id: Option<NodeFileId>,
    depth: usize,
) -> Result<(), String> {
    if depth > MAX_SCRUB_DEPTH {
        return Err(format!("受保护目录层级过深：{}", dir.display()));
    }
    let pinned_dir = nt_open_reparse(dir, PIN_DIR_ACCESS, SHARE_READ_WRITE)
        .map_err(|e| format!("锁定待清洗目录句柄失败（{}）：{e}", dir.display()))?;
    verify_handle_parent(&pinned_dir, expected_parent_final, dir)?;
    let dir_info = verify_dir_handle_attrs(&pinned_dir, false, dir)?;
    if let Some(root_id) = expected_root_id
        && read_non_sentinel_node_id(&pinned_dir, &dir_info, dir)? != root_id
    {
        return Err(format!("待清洗根目录句柄身份发生偏离：{}", dir.display()));
    }
    let dir_final = final_path_key_by_handle(&pinned_dir, dir)?;
    let entries =
        fs::read_dir(dir).map_err(|e| format!("遍历受保护目录失败（{}）：{e}", dir.display()))?;
    for entry in entries {
        let child = entry.map_err(|e| format!("读取目录项失败：{e}"))?.path();
        let meta = match fs::symlink_metadata(&child) {
            Ok(m) => m,
            Err(e) if e.kind() == ErrorKind::NotFound => continue,
            Err(e) => return Err(format!("读取子项元信息失败（{}）：{e}", child.display())),
        };
        let attrs = meta.file_attributes();
        if is_symlink_or_reparse(&meta) {
            if unlink_child_by_verified_handle(&child, attrs, elevated, &dir_final, true).is_err() {
                let kind = ExpectedNodeKind::ReparseShell;
                let links =
                    apply_child_security_by_handle(&child, psd, elevated, kind, &dir_final)?;
                let shared = links.is_some_and(|n| n > 1);
                unlink_child_by_verified_handle(&child, attrs, elevated, &dir_final, shared)
                    .map_err(|e| format!("移除重解析点失败（{}）：{e}", child.display()))?;
            }
        } else if meta.is_file() {
            let pre = precheck_file_links(&child, elevated, &dir_final)?;
            if pre == Some(0) {
                continue;
            }
            let links = match pre {
                Some(n) if n > 1 => Some(n),
                _ => apply_child_security_by_handle(
                    &child,
                    psd,
                    elevated,
                    ExpectedNodeKind::PlainFile,
                    &dir_final,
                )?,
            };
            if links.is_some_and(|n| n > 1) {
                unlink_child_by_verified_handle(&child, attrs, elevated, &dir_final, true)
                    .map_err(|e| format!("清理多硬链接文件失败（{}）：{e}", child.display()))?;
            }
        } else if meta.is_dir() {
            if apply_child_security_by_handle(
                &child,
                psd,
                elevated,
                ExpectedNodeKind::PlainDir,
                &dir_final,
            )?
            .is_some()
            {
                scrub_and_lock_children(&child, psd, elevated, &dir_final, None, depth + 1)?;
            }
        } else {
            return Err(format!("受保护目录内存在异常节点：{}", child.display()));
        }
    }
    Ok(())
}
