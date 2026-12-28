// 只读验证游戏进程主模块 PE 签名：在同一内核句柄上执行 SYNCHRONIZE 判活、非哨兵 FileId（128 位优先 + exFAT/FAT32 64 位回退）复核与取基址。
use crate::protocol_utils::is_cloud_reparse_tag;
use serde::Serialize;
#[rustfmt::skip]
use std::{
    fs::{self, OpenOptions}, mem::size_of, os::windows::{fs::OpenOptionsExt, io::AsRawHandle},
    path::Path, ptr, thread, time::Duration,
};
use tauri::WebviewWindow;
#[rustfmt::skip]
use windows_sys::Win32::{
    Foundation::{CloseHandle, FILETIME, HANDLE, INVALID_HANDLE_VALUE, WAIT_TIMEOUT},
    Storage::FileSystem::{
        BY_HANDLE_FILE_INFORMATION, FILE_ATTRIBUTE_DIRECTORY, FILE_ATTRIBUTE_REPARSE_POINT,
        FILE_ATTRIBUTE_TAG_INFO, FILE_FLAG_OPEN_REPARSE_POINT, FILE_ID_INFO, FILE_READ_ATTRIBUTES,
        FileAttributeTagInfo, FileIdInfo, GetFileInformationByHandle, GetFileInformationByHandleEx,
    },
    System::{
        Diagnostics::Debug::ReadProcessMemory,
        Threading::{GetProcessTimes, OpenProcess, PROCESS_QUERY_INFORMATION, PROCESS_SYNCHRONIZE, PROCESS_VM_READ, QueryFullProcessImageNameW, WaitForSingleObject},
    },
};
use zaiji_multi_launch::AccountProcess;

const LIST_MODULES_DEFAULT: u32 = 0x00;

// SAFETY: 链接 Windows kernel32.dll 导出的 K32EnumProcessModulesEx，签名与 Win32 Psapi.h 严格一致。
#[link(name = "kernel32")]
#[rustfmt::skip]
unsafe extern "system" {
    fn K32EnumProcessModulesEx(
        h_process: HANDLE, lph_module: *mut *mut core::ffi::c_void, cb: u32,
        lpcb_needed: *mut u32, dw_filter_flag: u32,
    ) -> i32;
}

/// 进程主模块签名与读取字节数只读诊断快照。
#[derive(Serialize)]
pub(crate) struct MemoryProbe {
    pid: u32,
    hex: String,
    signature_valid: bool,
    bytes_read: usize,
}

/// Win32 内核句柄 RAII 守卫，确保任意异常分支零句柄泄漏。
struct HandleGuard(HANDLE);

impl Drop for HandleGuard {
    #[rustfmt::skip]
    fn drop(&mut self) {
        if !self.0.is_null() && self.0 != INVALID_HANDLE_VALUE {
            // SAFETY: `self.0` 已排除空指针与 `INVALID_HANDLE_VALUE`，且由本守卫独占关闭一次。
            unsafe { CloseHandle(self.0); }
        }
    }
}

/// 非全零、非全 `0xFF` 哨兵的可执行映像文件唯一标识（优先 ReFS/NTFS 128 位标识，兼容 exFAT/FAT32 64 位回退）。
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum ImageFileId {
    V128(u64, [u8; 16]),
    V64(u32, u64),
}

/// 剥离 Windows 扩展盘符或 NT 内核对象前缀（含 `\??\UNC\` 与 `\\?\UNC\`，安全处理多字节 UTF-8 边界）并统一反斜杠。
#[rustfmt::skip]
pub(crate) fn strip_nt_or_verbatim_prefix(raw: &str) -> String {
    let trimmed = raw.trim().replace('/', "\\");
    if trimmed.get(..8).is_some_and(|p| p.eq_ignore_ascii_case(r"\\?\UNC\") || p.eq_ignore_ascii_case(r"\??\UNC\")) {
        format!(r"\\{}", trimmed.get(8..).unwrap_or(""))
    } else {
        trimmed.strip_prefix(r"\\?\").or_else(|| trimmed.strip_prefix(r"\??\")).unwrap_or(&trimmed).to_owned()
    }
}

/// 将 Windows 可执行映像路径规范化为剥离前缀后的小写比较键。
fn normalize_win_image(raw: &str) -> String {
    strip_nt_or_verbatim_prefix(raw).to_ascii_lowercase()
}

/// 从 `FileIdInfo` 与 `BY_HANDLE_FILE_INFORMATION` 提取非哨兵文件标识（排除 `[0; 16]`、`[0xFF; 16]`、`0` 与 `u64::MAX`）。
#[rustfmt::skip]
pub(crate) fn resolve_image_file_id(ext_128: Option<(u64, [u8; 16])>, vol32: u32, idx_high: u32, idx_low: u32) -> Option<ImageFileId> {
    if let Some((vol, id128)) = ext_128 && id128 != [0; 16] && id128 != [0xFF; 16] {
        return Some(ImageFileId::V128(vol, id128));
    }
    let id64 = (u64::from(idx_high) << 32) | u64::from(idx_low);
    (id64 != 0 && id64 != u64::MAX).then_some(ImageFileId::V64(vol32, id64))
}

/// 在已打开的 `FILE_FLAG_OPEN_REPARSE_POINT` 句柄上复核非目录、非受禁重解析点并提取非哨兵内核 `ImageFileId`。
#[rustfmt::skip]
fn read_plain_image_file_id(raw_path: &str) -> Option<ImageFileId> {
    let clean = strip_nt_or_verbatim_prefix(raw_path);
    let file = OpenOptions::new().access_mode(FILE_READ_ATTRIBUTES).share_mode(7)
        .custom_flags(FILE_FLAG_OPEN_REPARSE_POINT).open(Path::new(&clean)).ok()?;
    let h = file.as_raw_handle();
    // SAFETY: `bhfi`、`tag_info` 与 `id_info` 均为纯数值 POD 结构，`h` 为有效只读属性句柄且缓冲区字节大小精确匹配。
    unsafe {
        let mut bhfi: BY_HANDLE_FILE_INFORMATION = std::mem::zeroed();
        if GetFileInformationByHandle(h, &mut bhfi) == 0 || (bhfi.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY) != 0 { return None; }
        if (bhfi.dwFileAttributes & FILE_ATTRIBUTE_REPARSE_POINT) != 0 {
            let mut tag_info: FILE_ATTRIBUTE_TAG_INFO = std::mem::zeroed();
            let tag_ok = GetFileInformationByHandleEx(h, FileAttributeTagInfo, (&raw mut tag_info).cast(), size_of::<FILE_ATTRIBUTE_TAG_INFO>() as u32);
            if tag_ok == 0 || !is_cloud_reparse_tag(tag_info.ReparseTag) { return None; }
        }
        let mut id_info: FILE_ID_INFO = std::mem::zeroed();
        let ext_ok = GetFileInformationByHandleEx(h, FileIdInfo, (&raw mut id_info).cast(), size_of::<FILE_ID_INFO>() as u32);
        let ext_128 = (ext_ok != 0).then_some((id_info.VolumeSerialNumber, id_info.FileId.Identifier));
        resolve_image_file_id(ext_128, bhfi.dwVolumeSerialNumber, bhfi.nFileIndexHigh, bhfi.nFileIndexLow)
    }
}

/// 核验进程三元组身份：实盘文件存在时强制比对 128 位内核 `FileId`，离线合成样本回退规范化路径比对。
#[rustfmt::skip]
pub(crate) fn same_process_identity(actual_created: u64, actual_image: &str, expected: &AccountProcess) -> bool {
    if actual_created != expected.created { return false; }
    let (ca, cb) = (strip_nt_or_verbatim_prefix(actual_image), strip_nt_or_verbatim_prefix(&expected.image));
    if fs::symlink_metadata(&ca).is_ok() || fs::symlink_metadata(&cb).is_ok() {
        return matches!((read_plain_image_file_id(&ca), read_plain_image_file_id(&cb)), (Some(a), Some(b)) if a == b);
    }
    normalize_win_image(&ca) == normalize_win_image(&cb)
}

/// 在已打开的同一 `HANDLE` 上通过 `WaitForSingleObject(0)` 判活并复核创建时间与映像 `FileId`。
#[rustfmt::skip]
fn verify_open_handle_triple(handle: HANDLE, expected: &AccountProcess) -> Result<(), String> {
    // SAFETY: `handle` 具备 `PROCESS_SYNCHRONIZE` 权限，超时 `0` 非阻塞探测进程是否仍存活。
    if unsafe { WaitForSingleObject(handle, 0) } != WAIT_TIMEOUT {
        return Err("游戏进程已退出，请重新检测。".into());
    }
    let [mut created, mut exited, mut kernel, mut user] = [FILETIME::default(); 4];
    // SAFETY: `handle` 具备 `PROCESS_QUERY_INFORMATION` 权限，四个 `FILETIME` 均为栈上有效可写引用。
    if unsafe { GetProcessTimes(handle, &mut created, &mut exited, &mut kernel, &mut user) } == 0 {
        return Err(format!("无法复核游戏进程创建时间：{}", std::io::Error::last_os_error()));
    }
    let actual_created = (u64::from(created.dwHighDateTime) << 32) | u64::from(created.dwLowDateTime);
    let (mut buf, mut len) = (vec![0_u16; 32768], 32768_u32);
    // SAFETY: `buf` 容量为 `len` 个 `u16`，调用成功后系统仅初始化前 `len` 个宽字符。
    if unsafe { QueryFullProcessImageNameW(handle, 0, buf.as_mut_ptr(), &mut len) } == 0 {
        return Err(format!("无法复核游戏进程路径：{}", std::io::Error::last_os_error()));
    }
    let actual_image = String::from_utf16_lossy(&buf[..len as usize]);
    if !same_process_identity(actual_created, &actual_image, expected) {
        return Err("目标进程身份已变更（PID 复用或路径不符），已中止内存探针读取。".into());
    }
    Ok(())
}

/// 在已验证身份的同一进程句柄上直接通过 `K32EnumProcessModulesEx` 获取主模块基址（消除二次裸 `pid` 快照 TOCTOU）。
#[rustfmt::skip]
pub(crate) fn query_main_module_base_on_handle(handle: HANDLE) -> Result<*const core::ffi::c_void, String> {
    for attempt in 0..5 {
        let (mut main_mod, mut needed) = (ptr::null_mut(), 0_u32);
        // SAFETY: `handle` 具备 `PROCESS_QUERY_INFORMATION | PROCESS_VM_READ` 权限，传入单元素 `HMODULE` 缓冲读取首模块。
        let ok = unsafe { K32EnumProcessModulesEx(handle, &raw mut main_mod, size_of::<*mut core::ffi::c_void>() as u32, &raw mut needed, LIST_MODULES_DEFAULT) };
        if ok != 0 && !main_mod.is_null() { return Ok(main_mod.cast_const()); }
        if attempt < 4 { thread::sleep(Duration::from_millis(15)); continue; }
        return Err(format!("无法获取主模块基址：{}", std::io::Error::last_os_error()));
    }
    Err("无法获取主模块基址：模块表持续繁忙。".into())
}

/// 在阻塞线程池内执行目标阴阳师进程三元组核验、同句柄主模块基址查询与 2 字节只读 PE 头采样。
#[rustfmt::skip]
fn probe_process_memory_blocking(pid: u32) -> Result<MemoryProbe, String> {
    let expected = crate::reader_paths::verify_onmyoji_process(pid)?;
    // SAFETY: 仅申请只读查询、内存读取与同步判活权限，返回句柄立即交由 `HandleGuard` 托管关闭。
    let raw_handle = unsafe { OpenProcess(PROCESS_QUERY_INFORMATION | PROCESS_VM_READ | PROCESS_SYNCHRONIZE, 0, pid) };
    if raw_handle.is_null() { return Err(format!("无法打开游戏进程：{}", std::io::Error::last_os_error())); }
    let process = HandleGuard(raw_handle);
    verify_open_handle_triple(process.0, &expected)?;
    let base_addr = query_main_module_base_on_handle(process.0)?;
    let (mut bytes, mut count) = ([0_u8; 2], 0_usize);
    // SAFETY: 在同一已复核三元组句柄上仅读取主模块基址起始 2 字节到栈上 `bytes`。
    let ok = unsafe { ReadProcessMemory(process.0, base_addr, bytes.as_mut_ptr().cast(), bytes.len(), &mut count) };
    if ok == 0 { return Err(format!("读取游戏内存失败：{}", std::io::Error::last_os_error())); }
    if count != 2 { return Err(format!("读取不完整：仅取得 {count} 字节")); }
    Ok(MemoryProbe { pid, hex: format!("{:02X} {:02X}", bytes[0], bytes[1]), signature_valid: bytes == *b"MZ", bytes_read: count })
}

/// 异步只读检查游戏进程主模块 PE 头签名（不阻塞主 UI 线程）。
#[tauri::command]
pub(crate) async fn read_memory_probe(
    window: WebviewWindow,
    pid: u32,
) -> Result<MemoryProbe, String> {
    crate::window_acl::require_main_window(&window)?;
    tauri::async_runtime::spawn_blocking(move || probe_process_memory_blocking(pid))
        .await
        .map_err(|error| error.to_string())?
}
