// 只读验证游戏进程主模块的 PE 签名。
use crate::list_game_clients;
use serde::Serialize;
use windows_sys::Win32::Foundation::{CloseHandle, INVALID_HANDLE_VALUE};
use windows_sys::Win32::System::Diagnostics::Debug::ReadProcessMemory;
use windows_sys::Win32::System::Diagnostics::ToolHelp::{
    CreateToolhelp32Snapshot, MODULEENTRY32W, Module32FirstW, TH32CS_SNAPMODULE,
    TH32CS_SNAPMODULE32,
};
use windows_sys::Win32::System::Threading::{
    OpenProcess, PROCESS_QUERY_INFORMATION, PROCESS_VM_READ,
};
// MemoryProbe：进程主模块签名与读取字节数。
#[derive(Serialize)]
pub(crate) struct MemoryProbe {
    pid: u32,
    // 主模块前两个字节。
    hex: String,
    // 是否为有效的 PE 文件签名。
    signature_valid: bool,
    // 实际读取字节数。
    bytes_read: usize,
}

// 只读检查游戏进程的主模块；pid 为目标进程编号。
#[tauri::command]
pub(crate) fn read_memory_probe(pid: u32) -> Result<MemoryProbe, String> {
    if !list_game_clients()?.iter().any(|p| p.pid == pid) {
        return Err("游戏进程不存在或已退出，请重新检测。".into());
    }
    unsafe {
        // handle：目标进程的只读句柄。
        let handle = OpenProcess(PROCESS_QUERY_INFORMATION | PROCESS_VM_READ, 0, pid);
        if handle.is_null() {
            return Err(format!(
                "无法打开游戏进程：{}",
                std::io::Error::last_os_error()
            ));
        }
        // modules：目标进程的模块快照。
        let modules = CreateToolhelp32Snapshot(TH32CS_SNAPMODULE | TH32CS_SNAPMODULE32, pid);
        if modules == INVALID_HANDLE_VALUE {
            // error：失败时的系统错误。
            let error = std::io::Error::last_os_error();
            CloseHandle(handle);
            return Err(format!("无法读取模块信息：{error}"));
        }
        // module：主模块的信息。
        let mut module: MODULEENTRY32W = std::mem::zeroed();
        module.dwSize = std::mem::size_of::<MODULEENTRY32W>() as u32;
        if Module32FirstW(modules, &mut module) == 0 {
            // error：失败时的系统错误。
            let error = std::io::Error::last_os_error();
            CloseHandle(modules);
            CloseHandle(handle);
            return Err(format!("无法获取主模块：{error}"));
        }
        // bytes：主模块签名缓冲区。
        let mut bytes = [0u8; 2];
        // count：实际读取的字节数。
        let mut count = 0usize;
        // ok：Windows 接口是否成功。
        let ok = ReadProcessMemory(
            handle,
            module.modBaseAddr.cast(),
            bytes.as_mut_ptr().cast(),
            bytes.len(),
            &mut count,
        );
        // error：失败时的系统错误。
        let error = if ok == 0 {
            Some(std::io::Error::last_os_error())
        } else {
            None
        };
        CloseHandle(modules);
        CloseHandle(handle);
        if let Some(error) = error {
            return Err(format!("读取游戏内存失败：{error}"));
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
}
