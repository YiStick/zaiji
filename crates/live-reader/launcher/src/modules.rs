// 只读枚举目标模块（按完整规范化路径与内核 FileId 核验桥接 DLL 防旧基址错配）并定位系统加载函数。
use crate::bridge::err;
use crate::file_identity::{normalize_win_path, paths_refer_to_same_target};
use std::{path::Path, ptr};
use windows_sys::Win32::Foundation::{CloseHandle, HANDLE, INVALID_HANDLE_VALUE};
use windows_sys::Win32::System::Diagnostics::ToolHelp::{
    CreateToolhelp32Snapshot, Module32FirstW, Module32NextW, MODULEENTRY32W, TH32CS_SNAPMODULE,
    TH32CS_SNAPMODULE32,
};
use windows_sys::Win32::System::LibraryLoader::{
    GetModuleFileNameW, GetModuleHandleExW, GetModuleHandleW, GetProcAddress,
    GET_MODULE_HANDLE_EX_FLAG_FROM_ADDRESS, GET_MODULE_HANDLE_EX_FLAG_UNCHANGED_REFCOUNT,
};

fn read_wide_cstr(buf: &[u16]) -> String {
    let n = buf.iter().position(|c| *c == 0).unwrap_or(buf.len());
    String::from_utf16_lossy(&buf[..n])
}

/// 判定枚举到的模块项是否为目标桥接 DLL（兼容 `\??\`/`\\?\`/8.3 短路径与内核 FileId），同名异文件立即报错。
pub(crate) fn classify_module_match(
    mod_name: &str,
    mod_exe_path: &str,
    expected_dll: &Path,
) -> Result<bool, String> {
    let expected_name = expected_dll
        .file_name()
        .and_then(|n| n.to_str())
        .ok_or("桥接路径无效")?;
    if paths_refer_to_same_target(mod_exe_path, expected_dll) {
        return Ok(true);
    }
    if mod_name.eq_ignore_ascii_case(expected_name) {
        let loaded = normalize_win_path(mod_exe_path);
        return Err(format!(
            "目标进程已从不同路径加载同名桥接模块（已加载={loaded}），拒绝跨版本基址偏移复用"
        ));
    }
    Ok(false)
}

// 获取目标进程模块快照句柄；对模块列表并发变更（ERROR_BAD_LENGTH=24）执行有界退避重试。
// SAFETY: 仅调用只读系统快照 API，返回的有效句柄由调用方负责 CloseHandle。
unsafe fn open_module_snapshot(pid: u32) -> Result<HANDLE, String> {
    let mut attempts = 0;
    loop {
        let snapshot = CreateToolhelp32Snapshot(TH32CS_SNAPMODULE | TH32CS_SNAPMODULE32, pid);
        if snapshot != INVALID_HANDLE_VALUE {
            return Ok(snapshot);
        }
        let error = std::io::Error::last_os_error();
        if error.raw_os_error() != Some(24) || attempts >= 23 {
            return Err(format!("枚举目标模块: {error}"));
        }
        attempts += 1;
        std::thread::sleep(std::time::Duration::from_millis(50));
    }
}

/// 按模块名查找系统模块（如 `kernel32.dll`）在目标进程中的基址。
// SAFETY: 快照句柄在退出前必然关闭，`MODULEENTRY32W.dwSize` 按结构体字节长度初始化。
pub(crate) unsafe fn find_system_module_by_name(
    pid: u32,
    name: &str,
) -> Result<Option<usize>, String> {
    let snap = open_module_snapshot(pid)?;
    let mut e: MODULEENTRY32W = std::mem::zeroed();
    e.dwSize = std::mem::size_of::<MODULEENTRY32W>() as u32;
    let mut ok = Module32FirstW(snap, &mut e);
    let mut found = None;
    while ok != 0 {
        if read_wide_cstr(&e.szModule).eq_ignore_ascii_case(name) {
            found = Some(e.modBaseAddr as usize);
            break;
        }
        ok = Module32NextW(snap, &mut e);
    }
    CloseHandle(snap);
    Ok(found)
}

/// 按完整规范化路径与物理 FileId 查找已加载的桥接 DLL 基址；同名异文件立即报错拒绝偏移复用。
// SAFETY: 快照句柄在退出前必然关闭，所有缓冲区均来自系统填充的固定大小数组。
pub(crate) unsafe fn find_agent_module_by_path(
    pid: u32,
    canonical_dll: &Path,
) -> Result<Option<usize>, String> {
    let snap = open_module_snapshot(pid)?;
    let mut e: MODULEENTRY32W = std::mem::zeroed();
    e.dwSize = std::mem::size_of::<MODULEENTRY32W>() as u32;
    let mut ok = Module32FirstW(snap, &mut e);
    let mut outcome: Result<Option<usize>, String> = Ok(None);
    while ok != 0 {
        let mod_path = read_wide_cstr(&e.szExePath);
        let mod_name = read_wide_cstr(&e.szModule);
        match classify_module_match(&mod_name, &mod_path, canonical_dll) {
            Ok(true) => {
                outcome = Ok(Some(e.modBaseAddr as usize));
                break;
            }
            Ok(false) => {}
            Err(conflict) => {
                outcome = Err(conflict);
                break;
            }
        }
        ok = Module32NextW(snap, &mut e);
    }
    CloseHandle(snap);
    outcome
}

// pid 为已经校验的目标进程；返回其系统加载入口，使用 checked 算术并拦截路径截断。
// SAFETY: 使用 UNCHANGED_REFCOUNT 查询本进程 kernel32 导出所属模块且不增减模块引用计数。
pub(crate) unsafe fn loader_address(pid: u32) -> Result<usize, String> {
    let kernel = GetModuleHandleW("kernel32.dll\0".encode_utf16().collect::<Vec<_>>().as_ptr());
    if kernel.is_null() {
        return Err(err("查找 kernel32"));
    }
    let loader = GetProcAddress(kernel, c"LoadLibraryW".as_ptr().cast())
        .ok_or("找不到 LoadLibraryW")? as usize;
    let mut owner = ptr::null_mut();
    if GetModuleHandleExW(
        GET_MODULE_HANDLE_EX_FLAG_FROM_ADDRESS | GET_MODULE_HANDLE_EX_FLAG_UNCHANGED_REFCOUNT,
        loader as *const u16,
        &mut owner,
    ) == 0
    {
        return Err(err("查找系统函数所属模块"));
    }
    let mut buf = [0u16; 1024];
    let len = GetModuleFileNameW(owner, buf.as_mut_ptr(), buf.len() as u32) as usize;
    if len == 0 {
        return Err(err("读取系统模块名"));
    }
    if len >= buf.len() - 1 {
        return Err("系统模块路径超出缓冲区，拒绝截断解析".into());
    }
    let path = String::from_utf16_lossy(&buf[..len]);
    let owner_name = path.rsplit(['\\', '/']).next().ok_or("无效的模块名")?;
    let remote_owner =
        find_system_module_by_name(pid, owner_name)?.ok_or("目标进程缺少系统模块")?;
    let rva = loader
        .checked_sub(owner as usize)
        .ok_or("系统加载函数偏移计算下溢")?;
    remote_owner
        .checked_add(rva)
        .ok_or_else(|| "系统加载函数远程地址计算溢出".to_string())
}

#[cfg(test)]
#[path = "modules_tests.rs"]
mod tests;
