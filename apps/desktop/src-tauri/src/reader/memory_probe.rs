// 只读验证游戏进程主模块 PE 签名：异步移出主线程，并在同一内核句柄上复核进程三元组。
use crate::protocol_utils::is_forbidden_file_reparse;
use serde::Serialize;
use std::{fs, path::Path, thread, time::Duration};
use tauri::WebviewWindow;
use windows_sys::Win32::{
    Foundation::{CloseHandle, ERROR_BAD_LENGTH, FILETIME, HANDLE, INVALID_HANDLE_VALUE},
    System::{
        Diagnostics::{
            Debug::ReadProcessMemory,
            ToolHelp::{
                CreateToolhelp32Snapshot, MODULEENTRY32W, Module32FirstW, TH32CS_SNAPMODULE,
                TH32CS_SNAPMODULE32,
            },
        },
        Threading::{
            GetProcessTimes, OpenProcess, PROCESS_QUERY_INFORMATION, PROCESS_VM_READ,
            QueryFullProcessImageNameW,
        },
    },
};
use zaiji_multi_launch::AccountProcess;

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
    fn drop(&mut self) {
        if !self.0.is_null() && self.0 != INVALID_HANDLE_VALUE {
            // SAFETY: `self.0` 已排除空指针与 `INVALID_HANDLE_VALUE`，且由本守卫独占关闭一次。
            unsafe {
                CloseHandle(self.0);
            }
        }
    }
}

fn normalize_win_image(raw: &str) -> String {
    let trimmed = raw.trim().replace('/', "\\");
    trimmed
        .strip_prefix(r"\\?\")
        .or_else(|| trimmed.strip_prefix(r"\??\"))
        .unwrap_or(&trimmed)
        .to_ascii_lowercase()
}

pub(crate) fn same_process_identity(
    actual_created: u64,
    actual_image: &str,
    expected: &AccountProcess,
) -> bool {
    if actual_created != expected.created {
        return false;
    }
    if normalize_win_image(actual_image) == normalize_win_image(&expected.image) {
        return true;
    }
    let is_plain = |p: &Path| {
        fs::symlink_metadata(p).is_ok_and(|m| m.is_file() && !is_forbidden_file_reparse(p, &m))
    };
    let (pa, pb) = (Path::new(actual_image), Path::new(&expected.image));
    is_plain(pa)
        && is_plain(pb)
        && matches!((fs::canonicalize(pa), fs::canonicalize(pb)), (Ok(a), Ok(b)) if a == b)
}

/// 在已打开的同一 `HANDLE` 上复核进程仍存活且创建时间与映像路径精确匹配预期三元组。
fn verify_open_handle_triple(handle: HANDLE, expected: &AccountProcess) -> Result<(), String> {
    let (mut created, mut exited, mut kernel, mut user) = (
        FILETIME::default(),
        FILETIME::default(),
        FILETIME::default(),
        FILETIME::default(),
    );
    // SAFETY: `handle` 具备 `PROCESS_QUERY_INFORMATION` 权限，四个 `FILETIME` 均为栈上有效可写引用。
    let ok_times =
        unsafe { GetProcessTimes(handle, &mut created, &mut exited, &mut kernel, &mut user) };
    if ok_times == 0 {
        return Err(format!(
            "无法复核游戏进程创建时间：{}",
            std::io::Error::last_os_error()
        ));
    }
    if exited.dwHighDateTime != 0 || exited.dwLowDateTime != 0 {
        return Err("游戏进程已退出，请重新检测。".into());
    }
    let actual_created =
        (u64::from(created.dwHighDateTime) << 32) | u64::from(created.dwLowDateTime);
    let mut buf = vec![0_u16; 32768];
    let mut len = buf.len() as u32;
    // SAFETY: `buf` 容量为 `len` 个 `u16`，调用成功后系统仅初始化前 `len` 个宽字符。
    let ok_img = unsafe { QueryFullProcessImageNameW(handle, 0, buf.as_mut_ptr(), &mut len) };
    if ok_img == 0 {
        return Err(format!(
            "无法复核游戏进程路径：{}",
            std::io::Error::last_os_error()
        ));
    }
    let actual_image = String::from_utf16_lossy(&buf[..len as usize]);
    if !same_process_identity(actual_created, &actual_image, expected) {
        return Err("目标进程身份已变更（PID 复用或路径不符），已中止内存探针读取。".into());
    }
    Ok(())
}

/// 获取目标进程模块快照；遇到模块加载期瞬时 `ERROR_BAD_LENGTH` 时执行最多 5 次短退避重试。
fn open_module_snapshot(pid: u32) -> Result<HandleGuard, String> {
    let flags = TH32CS_SNAPMODULE | TH32CS_SNAPMODULE32;
    for attempt in 0..5 {
        // SAFETY: `CreateToolhelp32Snapshot` 为只读内核快照调用，失败返回 `INVALID_HANDLE_VALUE`。
        let snap = unsafe { CreateToolhelp32Snapshot(flags, pid) };
        if snap != INVALID_HANDLE_VALUE {
            return Ok(HandleGuard(snap));
        }
        let err = std::io::Error::last_os_error();
        if err.raw_os_error() == Some(ERROR_BAD_LENGTH as i32) && attempt < 4 {
            thread::sleep(Duration::from_millis(15));
            continue;
        }
        return Err(format!("无法读取模块信息：{err}"));
    }
    Err("无法读取模块信息：模块列表持续繁忙。".into())
}

fn probe_process_memory_blocking(pid: u32) -> Result<MemoryProbe, String> {
    let expected = crate::reader_paths::verify_onmyoji_process(pid)?;
    // SAFETY: 仅申请只读查询与内存读取权限，返回句柄立即交由 `HandleGuard` 托管关闭。
    let raw_handle = unsafe { OpenProcess(PROCESS_QUERY_INFORMATION | PROCESS_VM_READ, 0, pid) };
    if raw_handle.is_null() {
        return Err(format!(
            "无法打开游戏进程：{}",
            std::io::Error::last_os_error()
        ));
    }
    let process = HandleGuard(raw_handle);
    verify_open_handle_triple(process.0, &expected)?;
    let modules = open_module_snapshot(pid)?;
    // SAFETY: `MODULEENTRY32W` 为纯 C POD 结构体，零初始化后立即设置正确的 `dwSize`。
    let mut module: MODULEENTRY32W = unsafe { std::mem::zeroed() };
    module.dwSize = std::mem::size_of::<MODULEENTRY32W>() as u32;
    // SAFETY: `modules.0` 为有效模块快照句柄，`module` 已按 ABI 填入 `dwSize`。
    if unsafe { Module32FirstW(modules.0, &mut module) } == 0 {
        return Err(format!(
            "无法获取主模块：{}",
            std::io::Error::last_os_error()
        ));
    }
    let mut bytes = [0u8; 2];
    let mut count = 0usize;
    // SAFETY: 在已复核三元组的只读进程句柄上仅读取主模块基址起始 2 字节到栈上 `bytes`。
    let ok = unsafe {
        ReadProcessMemory(
            process.0,
            module.modBaseAddr.cast(),
            bytes.as_mut_ptr().cast(),
            bytes.len(),
            &mut count,
        )
    };
    if ok == 0 {
        return Err(format!(
            "读取游戏内存失败：{}",
            std::io::Error::last_os_error()
        ));
    }
    if count != 2 {
        return Err(format!("读取不完整：仅取得 {count} 字节"));
    }
    Ok(MemoryProbe {
        pid,
        hex: format!("{:02X} {:02X}", bytes[0], bytes[1]),
        signature_valid: bytes == *b"MZ",
        bytes_read: count,
    })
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
