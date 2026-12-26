// 只读枚举目标模块并定位系统加载函数，保留模块变化时的有界重试。
use crate::bridge::err;
use std::ptr;
use windows_sys::Win32::Foundation::{CloseHandle, INVALID_HANDLE_VALUE};
use windows_sys::Win32::System::Diagnostics::ToolHelp::{
    CreateToolhelp32Snapshot, Module32FirstW, Module32NextW, MODULEENTRY32W, TH32CS_SNAPMODULE,
    TH32CS_SNAPMODULE32,
};
use windows_sys::Win32::System::LibraryLoader::{
    GetModuleFileNameW, GetModuleHandleExW, GetModuleHandleW, GetProcAddress,
    GET_MODULE_HANDLE_EX_FLAG_FROM_ADDRESS, GET_MODULE_HANDLE_EX_FLAG_UNCHANGED_REFCOUNT,
};

// 查找目标进程中指定模块的基址；pid 为进程编号，name 为模块名。
// SAFETY: CreateToolhelp32Snapshot 返回的有效句柄必在函数退出前 CloseHandle，MODULEENTRY32W.dwSize 已正确初始化。
pub(crate) unsafe fn find_module(pid: u32, name: &str) -> Result<Option<usize>, String> {
    // attempts：仅对模块列表正在变化的情况做有界退避。
    let mut attempts = 0;
    // snap：成功取得的模块快照，耗尽重试时由上层绑定监听稍后再次尝试。
    let snap = loop {
        // 游戏加载模块期间 Windows 可能暂时返回 ERROR_BAD_LENGTH，短暂退避后重新快照。
        let snapshot = CreateToolhelp32Snapshot(TH32CS_SNAPMODULE | TH32CS_SNAPMODULE32, pid);
        if snapshot != INVALID_HANDLE_VALUE {
            break snapshot;
        }
        // error：必须立即保存系统错误，避免后续调用覆盖错误码。
        let error = std::io::Error::last_os_error();
        if error.raw_os_error() != Some(24) || attempts >= 23 {
            return Err(format!("枚举目标模块: {error}"));
        }
        attempts += 1;
        std::thread::sleep(std::time::Duration::from_millis(50));
    };
    // e：当前模块记录。
    let mut e: MODULEENTRY32W = std::mem::zeroed();
    e.dwSize = std::mem::size_of::<MODULEENTRY32W>() as u32;
    // ok：模块枚举是否成功。
    let mut ok = Module32FirstW(snap, &mut e);
    // found：查找到的模块基址。
    let mut found = None;
    while ok != 0 {
        // n：模块名的有效长度。
        let n = e
            .szModule
            .iter()
            .position(|c| *c == 0)
            .unwrap_or(e.szModule.len());
        if String::from_utf16_lossy(&e.szModule[..n]).eq_ignore_ascii_case(name) {
            found = Some(e.modBaseAddr as usize);
            break;
        }
        ok = Module32NextW(snap, &mut e);
    }
    CloseHandle(snap);
    Ok(found)
}

// pid 为已经校验的目标进程；返回其系统加载入口，不假设跨进程模块基址相同。
// SAFETY: 使用 UNCHANGED_REFCOUNT 查询本进程 kernel32 导出所属模块且不泄漏模块引用计数，路径缓冲按 WCHAR 容量传入。
pub(crate) unsafe fn loader_address(pid: u32) -> Result<usize, String> {
    // kernel：本进程的系统模块句柄。
    let kernel = GetModuleHandleW("kernel32.dll\0".encode_utf16().collect::<Vec<_>>().as_ptr());
    if kernel.is_null() {
        return Err(err("查找 kernel32"));
    }
    // loader：系统加载函数地址。
    let loader = GetProcAddress(kernel, c"LoadLibraryW".as_ptr().cast())
        .ok_or("找不到 LoadLibraryW")? as usize;
    // owner：加载函数所属模块句柄。
    let mut owner = ptr::null_mut();
    if GetModuleHandleExW(
        GET_MODULE_HANDLE_EX_FLAG_FROM_ADDRESS | GET_MODULE_HANDLE_EX_FLAG_UNCHANGED_REFCOUNT,
        loader as *const u16,
        &mut owner,
    ) == 0
    {
        return Err(err("查找系统函数所属模块"));
    }
    // buf：模块路径缓冲区。
    let mut buf = [0u16; 1024];
    // len：模块路径长度。
    let len = GetModuleFileNameW(owner, buf.as_mut_ptr(), buf.len() as u32) as usize;
    if len == 0 {
        return Err(err("读取系统模块名"));
    }
    // path：系统模块完整路径。
    let path = String::from_utf16_lossy(&buf[..len]);
    // owner_name：系统模块文件名。
    let owner_name = path.rsplit(['\\', '/']).next().ok_or("无效的模块名")?;
    // remote_owner：目标进程中对应系统模块基址。
    let remote_owner = find_module(pid, owner_name)?.ok_or("目标进程缺少系统模块")?;
    // remote_loader：目标进程中加载函数地址。
    Ok(remote_owner + (loader - owner as usize))
}

#[cfg(test)]
#[path = "modules_tests.rs"]
mod tests;
