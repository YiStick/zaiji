//! 同用户无管理员权限 Win32 PEB 远端只读内存读取底层辅助。

use std::{collections::BTreeMap, ffi::c_void, io};
use windows_sys::Win32::{
    Foundation::HANDLE,
    System::{
        Diagnostics::Debug::ReadProcessMemory,
        Memory::{MEM_COMMIT, MEMORY_BASIC_INFORMATION, PAGE_GUARD, PAGE_NOACCESS, VirtualQueryEx},
    },
};

#[path = "multi_process_peb_arch.rs"]
mod arch;
pub(super) use arch::is_supported_x64_target;

/// 编译期静态断言：当前 PEB 与 `UNICODE_STRING` 硬编码偏移专用于 64 位指针宽度架构。
const _: () = assert!(usize::BITS == 64);

/// `CurrentDirectory.DosPath` 字节读取硬上限（32 KiB）。
const MAX_DIR_BYTES: usize = 32 * 1024;
/// 进程环境块字节读取硬上限（512 KiB），防止畸形指针引发大内存分配。
const MAX_ENV_BYTES: usize = 512 * 1024;
/// Windows x64 `PEB.ProcessParameters` 偏移量。
pub(super) const PEB_PROCESS_PARAMETERS_OFFSET: usize = 0x20;
/// Windows x64 `RTL_USER_PROCESS_PARAMETERS.CurrentDirectory.DosPath` 偏移量。
pub(super) const PARAMS_CURRENT_DIR_OFFSET: usize = 0x38;
/// Windows x64 `RTL_USER_PROCESS_PARAMETERS.Environment` 指针偏移量。
pub(super) const PARAMS_ENVIRONMENT_OFFSET: usize = 0x80;
/// Windows x64 `RTL_USER_PROCESS_PARAMETERS.EnvironmentSize` 偏移量（Win7+ 稳定）。
pub(super) const PARAMS_ENVIRONMENT_SIZE_OFFSET: usize = 0x3F0;

/// Win32 `NtQueryInformationProcess(ProcessBasicInformation)` 返回结构体（x64 布局）。
#[repr(C)]
pub(super) struct ProcessBasicInformation {
    pub exit_status: i32,
    pub _pad0: u32,
    pub peb_base_address: usize,
    pub affinity_mask: usize,
    pub base_priority: i32,
    pub _pad1: u32,
    pub unique_process_id: usize,
    pub inherited_from_unique_process_id: usize,
}

/// Win32 `UNICODE_STRING` 结构体（x64 布局）。
#[repr(C)]
struct UnicodeString64 {
    length: u16,
    maximum_length: u16,
    _pad: u32,
    buffer: usize,
}

// SAFETY: 绑定 Windows ntdll.dll 公开导出的 NtQueryInformationProcess C/system ABI 签名。
#[link(name = "ntdll")]
unsafe extern "system" {
    /// 只读查询目标进程基本信息，仅传入 `ProcessBasicInformation (0)`。
    pub(super) fn NtQueryInformationProcess(
        process_handle: HANDLE,
        process_information_class: u32,
        process_information: *mut c_void,
        process_information_length: u32,
        return_length: *mut u32,
    ) -> i32;
}

/// 从目标进程地址空间只读拷贝固定长度字节缓冲区。
fn read_remote_bytes(handle: HANDLE, address: usize, len: usize) -> Result<Vec<u8>, String> {
    if address == 0 || len == 0 {
        return Err("远端内存地址或长度无效。".into());
    }
    let mut buffer = vec![0_u8; len];
    let mut read = 0_usize;
    // SAFETY: handle 为已核实有效且含 PROCESS_VM_READ 的只读句柄；buffer 拥有 len 字节可写空间。
    let ok = unsafe {
        ReadProcessMemory(
            handle,
            address as *const c_void,
            buffer.as_mut_ptr().cast(),
            len,
            &mut read,
        )
    };
    if ok == 0 || read == 0 {
        return Err(format!(
            "读取进程只读内存失败：{}",
            io::Error::last_os_error()
        ));
    }
    buffer.truncate(read);
    Ok(buffer)
}

/// 从目标进程只读拷贝单个 `usize` 指针或长度字段。
pub(super) fn read_remote_usize(handle: HANDLE, address: usize) -> Result<usize, String> {
    let bytes = read_remote_bytes(handle, address, std::mem::size_of::<usize>())?;
    let array: [u8; std::mem::size_of::<usize>()] = bytes
        .try_into()
        .map_err(|_| "读取进程指针字节数不完整。".to_owned())?;
    Ok(usize::from_ne_bytes(array))
}

/// 从目标进程只读拷贝 `UNICODE_STRING` 并解码为 Rust 字符串。
pub(super) fn read_unicode_string(
    handle: HANDLE,
    address: usize,
) -> Result<Option<String>, String> {
    let bytes = read_remote_bytes(handle, address, std::mem::size_of::<UnicodeString64>())?;
    if bytes.len() < std::mem::size_of::<UnicodeString64>() {
        return Ok(None);
    }
    let length = u16::from_ne_bytes([bytes[0], bytes[1]]) as usize;
    let buffer_ptr = usize::from_ne_bytes([
        bytes[8], bytes[9], bytes[10], bytes[11], bytes[12], bytes[13], bytes[14], bytes[15],
    ]);
    if length == 0 || buffer_ptr == 0 || length > MAX_DIR_BYTES || !length.is_multiple_of(2) {
        return Ok(None);
    }
    let raw = read_remote_bytes(handle, buffer_ptr, length)?;
    let units: Vec<u16> = raw
        .as_chunks::<2>()
        .0
        .iter()
        .map(|c| u16::from_ne_bytes(*c))
        .collect();
    Ok(Some(String::from_utf16_lossy(&units)))
}

/// 结合 `VirtualQueryEx` 钳制环境块可读字节数并提取白名单键值对。
pub(super) fn read_environment(
    handle: HANDLE,
    env_ptr: usize,
    hinted_size: usize,
    parse: fn(&[u16]) -> BTreeMap<String, String>,
) -> Result<BTreeMap<String, String>, String> {
    if env_ptr == 0 {
        return Ok(BTreeMap::new());
    }
    let mut mbi = MEMORY_BASIC_INFORMATION::default();
    // SAFETY: handle 持有 PROCESS_QUERY_INFORMATION；mbi 大小与布局与 Win32 API 匹配。
    let queried = unsafe {
        VirtualQueryEx(
            handle,
            env_ptr as *const c_void,
            &mut mbi,
            std::mem::size_of::<MEMORY_BASIC_INFORMATION>(),
        )
    };
    if queried == 0 || mbi.State != MEM_COMMIT || (mbi.Protect & (PAGE_NOACCESS | PAGE_GUARD)) != 0
    {
        return Err("进程环境块内存页不可读。".into());
    }
    let region_end = (mbi.BaseAddress as usize).saturating_add(mbi.RegionSize);
    let region_available = region_end.saturating_sub(env_ptr);
    let target_len = if hinted_size > 0 {
        hinted_size.min(region_available)
    } else {
        region_available
    }
    .min(MAX_ENV_BYTES);
    if target_len < 2 {
        return Ok(BTreeMap::new());
    }
    let raw = read_remote_bytes(handle, env_ptr, target_len)?;
    let units: Vec<u16> = raw
        .as_chunks::<2>()
        .0
        .iter()
        .map(|c| u16::from_ne_bytes(*c))
        .collect();
    Ok(parse(&units))
}
