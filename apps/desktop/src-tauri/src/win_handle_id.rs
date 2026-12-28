//! `NtOpenFile` 原生 UTF-16 零损句柄打开、128 位非哨兵 `FILE_ID_INFO` 与零额外权限链接数查询。

pub(super) use super::local_path::{final_path_key_by_handle, verify_handle_parent};

use std::{
    fs::File,
    mem::size_of,
    os::windows::{
        ffi::OsStrExt,
        io::{AsRawHandle, FromRawHandle},
    },
    path::Path,
    ptr,
};
use windows_sys::Win32::{
    Foundation::HANDLE,
    Storage::FileSystem::{
        BY_HANDLE_FILE_INFORMATION, FILE_ID_INFO, FILE_LIST_DIRECTORY, FILE_READ_ATTRIBUTES,
        FILE_SHARE_DELETE, FILE_SHARE_READ, FILE_SHARE_WRITE, FILE_STANDARD_INFO, FileIdInfo,
        FileStandardInfo, GetFileInformationByHandle, GetFileInformationByHandleEx,
    },
};

pub(super) const SHARE_READ_WRITE: u32 = FILE_SHARE_READ | FILE_SHARE_WRITE;
pub(super) const SHARE_ALL: u32 = FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE;
pub(super) const PIN_DIR_ACCESS: u32 = FILE_LIST_DIRECTORY | FILE_READ_ATTRIBUTES;
const OBJ_CASE_INSENSITIVE: u32 = 0x0000_0040;
const NT_OPEN_REPARSE_BACKUP: u32 = 0x0020_0000 | 0x0000_4000;
const BS: u16 = b'\\' as u16;
const VERBATIM_PREFIX: [u16; 4] = [BS, BS, b'?' as u16, BS];
const NT_PREFIX: [u16; 4] = [BS, b'?' as u16, b'?' as u16, BS];

#[repr(C)]
#[rustfmt::skip]
struct UnicodeString { length: u16, maximum_length: u16, buffer: *mut u16 }
#[repr(C)]
#[rustfmt::skip]
struct ObjectAttributes {
    length: u32, root_directory: HANDLE, object_name: *mut UnicodeString,
    attributes: u32, security_descriptor: *mut core::ffi::c_void, security_quality_of_service: *mut core::ffi::c_void,
}
#[repr(C)]
#[rustfmt::skip]
struct IoStatusBlock { status_or_ptr: *mut core::ffi::c_void, information: usize }

#[link(name = "ntdll")]
#[rustfmt::skip]
// SAFETY: 链接 Windows 系统库 ntdll.dll 的稳定原生系统调用 NtOpenFile 与 RtlNtStatusToDosError，签名匹配 WDK ABI。
unsafe extern "system" {
    fn NtOpenFile(h: *mut HANDLE, acc: u32, oa: *const ObjectAttributes, io: *mut IoStatusBlock, sh: u32, op: u32) -> i32;
    fn RtlNtStatusToDosError(status: i32) -> u32;
}

/// 纯 UTF-16 无损（保留未配对代理项并剥离非根末尾 `\`）构造 `\??\` 路径并经 `NtOpenFile` 零 `SYNCHRONIZE` 打开外壳句柄。
pub(super) fn nt_open_reparse(path: &Path, access: u32, share: u32) -> std::io::Result<File> {
    let units: Vec<u16> = path
        .as_os_str()
        .encode_wide()
        .map(|u| if u == b'/' as u16 { BS } else { u })
        .collect();
    let body = units
        .strip_prefix(&VERBATIM_PREFIX)
        .or_else(|| units.strip_prefix(&NT_PREFIX))
        .unwrap_or(&units);
    let mut wide = Vec::with_capacity(4 + body.len() + 1);
    wide.extend_from_slice(&NT_PREFIX);
    wide.extend_from_slice(body);
    while wide.len() > 7 && wide.last() == Some(&BS) {
        wide.pop();
    }
    let max_bytes = u16::try_from(wide.len().saturating_add(1).saturating_mul(2))
        .map_err(|_| std::io::Error::from_raw_os_error(206))?;
    wide.push(0);
    let mut us = UnicodeString {
        length: max_bytes - 2,
        maximum_length: max_bytes,
        buffer: wide.as_mut_ptr(),
    };
    #[rustfmt::skip]
    let oa = ObjectAttributes {
        length: size_of::<ObjectAttributes>() as u32, root_directory: ptr::null_mut(),
        object_name: &raw mut us, attributes: OBJ_CASE_INSENSITIVE,
        security_descriptor: ptr::null_mut(), security_quality_of_service: ptr::null_mut(),
    };
    let mut iosb = IoStatusBlock {
        status_or_ptr: ptr::null_mut(),
        information: 0,
    };
    let mut h = ptr::null_mut();
    // SAFETY: `oa` 与 `us` 指向当前栈帧存活的偶数对齐 UTF-16 `\??\` 缓冲；成功后有效句柄交由 `File` 独占关闭。
    #[rustfmt::skip]
    let st = unsafe { NtOpenFile(&raw mut h, access, &raw const oa, &raw mut iosb, share, NT_OPEN_REPARSE_BACKUP) };
    if st < 0 || h.is_null() {
        // SAFETY: `RtlNtStatusToDosError` 为纯状态码映射函数。
        let err = unsafe { RtlNtStatusToDosError(st) } as i32;
        return Err(std::io::Error::from_raw_os_error(err));
    }
    // SAFETY: `NtOpenFile` 返回非空成功句柄，立即移交所有权给 `std::fs::File`。
    Ok(unsafe { File::from_raw_handle(h) })
}

/// 非哨兵内核文件唯一标识（优先采用 ReFS/NTFS 128 位 `FILE_ID_INFO`，回退非哨兵 64 位索引）。
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub(super) enum NodeFileId {
    /// 64 位卷序列号 + 128 位扩展文件标识符。
    V128(u64, [u8; 16]),
    /// 32 位卷序列号 + 64 位传统文件索引。
    V64(u32, u64),
}

/// 读取已打开句柄的 `BY_HANDLE_FILE_INFORMATION` 元信息（要求句柄具备 `FILE_READ_ATTRIBUTES`）。
pub(super) fn read_handle_info(
    file: &File,
    path: &Path,
) -> Result<BY_HANDLE_FILE_INFORMATION, String> {
    // SAFETY: `BY_HANDLE_FILE_INFORMATION` 为纯数值 POD 结构，全零初始化后交由有效句柄填充。
    unsafe {
        let mut info: BY_HANDLE_FILE_INFORMATION = std::mem::zeroed();
        if GetFileInformationByHandle(file.as_raw_handle(), &mut info) == 0 {
            let err = std::io::Error::last_os_error();
            return Err(format!("读取句柄信息失败（{}）：{err}", path.display()));
        }
        Ok(info)
    }
}

/// 经零额外访问权限要求的 `FileStandardInfo` 读取句柄是否为目录及硬链接数（可在纯 `DELETE` 或 `WRITE_DAC` 句柄上调用）。
pub(super) fn read_standard_link_info(file: &File) -> Option<(bool, u32)> {
    // SAFETY: `FILE_STANDARD_INFO` 为纯数值 POD 结构，`IopQueryOperationAccess` 对 `FileStandardInfo` 要求 0 额外访问位。
    unsafe {
        let mut st: FILE_STANDARD_INFO = std::mem::zeroed();
        let sz = size_of::<FILE_STANDARD_INFO>() as u32;
        let ok = GetFileInformationByHandleEx(
            file.as_raw_handle(),
            FileStandardInfo,
            (&raw mut st).cast(),
            sz,
        );
        (ok != 0).then_some((st.Directory, st.NumberOfLinks))
    }
}

/// 读取已打开句柄的非零、非全 `0xFF` 哨兵内核文件唯一标识，防止哨兵值碰撞导致误判为同一节点。
pub(super) fn read_non_sentinel_node_id(
    file: &File,
    info: &BY_HANDLE_FILE_INFORMATION,
    path: &Path,
) -> Result<NodeFileId, String> {
    // SAFETY: `FILE_ID_INFO` 为纯数值 POD 结构，传入字节大小严格匹配 `FileIdInfo`。
    let ext_ok = unsafe {
        let mut id_info: FILE_ID_INFO = std::mem::zeroed();
        let sz = size_of::<FILE_ID_INFO>() as u32;
        let ok = GetFileInformationByHandleEx(
            file.as_raw_handle(),
            FileIdInfo,
            (&raw mut id_info).cast(),
            sz,
        );
        (ok != 0).then_some((id_info.VolumeSerialNumber, id_info.FileId.Identifier))
    };
    if let Some((vol, id128)) = ext_ok
        && id128 != [0; 16]
        && id128 != [0xFF; 16]
    {
        return Ok(NodeFileId::V128(vol, id128));
    }
    let id64 = ((info.nFileIndexHigh as u64) << 32) | (info.nFileIndexLow as u64);
    (id64 != 0 && id64 != u64::MAX)
        .then_some(NodeFileId::V64(info.dwVolumeSerialNumber, id64))
        .ok_or_else(|| format!("无法获取非哨兵内核文件标识：{}", path.display()))
}
