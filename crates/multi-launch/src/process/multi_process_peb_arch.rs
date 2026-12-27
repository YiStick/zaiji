//! 目标进程与当前进程 x64（AMD64）架构对称核验，防止在 WOW64 或 ARM64 进程上误读 x64 PEB 偏移。

use std::{ffi::c_void, io};
use windows_sys::Win32::{
    Foundation::HANDLE,
    System::Threading::{GetCurrentProcess, IsWow64Process},
};

/// PE 机器架构码：`IMAGE_FILE_MACHINE_UNKNOWN`（与宿主原生架构一致）与 `IMAGE_FILE_MACHINE_AMD64`。
const IMAGE_FILE_MACHINE_UNKNOWN: u16 = 0;
const IMAGE_FILE_MACHINE_AMD64: u16 = 0x8664;

// SAFETY: 绑定 Windows kernel32.dll 公开导出的模块句柄与函数地址查询 C/system ABI 签名。
#[link(name = "kernel32")]
unsafe extern "system" {
    fn GetModuleHandleW(lp_module_name: *const u16) -> *mut c_void;
    fn GetProcAddress(h_module: *mut c_void, lp_proc_name: *const u8) -> *const c_void;
}

/// 核实目标进程与当前进程均运行于原生/仿真 x64（AMD64）架构。
pub(crate) fn is_supported_x64_target(handle: HANDLE) -> Result<bool, String> {
    type IsWow64Process2Fn = unsafe extern "system" fn(HANDLE, *mut u16, *mut u16) -> i32;
    let kernel32 = windows::core::w!("kernel32.dll");
    // SAFETY: kernel32.dll 在当前 Win32 进程生命周期内常驻加载，传入静态以零结尾的模块名与 ASCII 符号名。
    let proc_addr = unsafe {
        let module = GetModuleHandleW(kernel32.as_ptr());
        if module.is_null() {
            std::ptr::null()
        } else {
            GetProcAddress(module, c"IsWow64Process2".as_ptr().cast())
        }
    };
    if !proc_addr.is_null() {
        // SAFETY: IsWow64Process2 签名与 Microsoft 公开文档严格一致。
        let is_wow64_2: IsWow64Process2Fn = unsafe { std::mem::transmute(proc_addr) };
        let (mut target_proc, mut target_native) = (0_u16, 0_u16);
        let (mut self_proc, mut self_native) = (0_u16, 0_u16);
        // SAFETY: handle 与 GetCurrentProcess() 均为具备查询权限的有效句柄，输出指针指向栈上有效 u16。
        let ok = unsafe {
            is_wow64_2(handle, &mut target_proc, &mut target_native) != 0
                && is_wow64_2(GetCurrentProcess(), &mut self_proc, &mut self_native) != 0
        };
        if !ok {
            return Err(format!("无法核实进程架构：{}", io::Error::last_os_error()));
        }
        let target_arch = if target_proc == IMAGE_FILE_MACHINE_UNKNOWN {
            target_native
        } else {
            target_proc
        };
        let self_arch = if self_proc == IMAGE_FILE_MACHINE_UNKNOWN {
            self_native
        } else {
            self_proc
        };
        return Ok(target_arch == IMAGE_FILE_MACHINE_AMD64 && self_arch == IMAGE_FILE_MACHINE_AMD64);
    }
    let (mut target_wow64, mut self_wow64) = (0_i32, 0_i32);
    // SAFETY: 旧系统无 IsWow64Process2 时回退对称校验双方均非 32 位 WOW64 进程。
    let ok = unsafe {
        IsWow64Process(handle, &mut target_wow64) != 0
            && IsWow64Process(GetCurrentProcess(), &mut self_wow64) != 0
    };
    if !ok {
        return Err(format!("无法核实进程位数：{}", io::Error::last_os_error()));
    }
    Ok(target_wow64 == 0 && self_wow64 == 0)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn current_x64_test_process_passes_arch_verification() {
        // SAFETY: GetCurrentProcess 返回当前进程伪句柄，具备查询自身架构权限。
        assert!(is_supported_x64_target(unsafe { GetCurrentProcess() }).unwrap());
    }
}
