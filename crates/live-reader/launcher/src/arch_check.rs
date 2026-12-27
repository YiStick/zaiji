// 跨进程架构一致性核验：优先使用 GetProcessInformation / IsWow64Process2 精确对比机器码，杜绝 x64/ARM64/x86 异构错配注入。
use crate::bridge::err;
use std::mem::{size_of, transmute_copy};
use windows_sys::Win32::Foundation::HANDLE;
use windows_sys::Win32::System::LibraryLoader::{GetModuleHandleW, GetProcAddress};
use windows_sys::Win32::System::Threading::{GetCurrentProcess, IsWow64Process};

/// 启动器允许访问的目标进程类别白名单。
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum AllowedTargetKind {
    /// 正式阴阳师桌面客户端双可执行文件（`onmyoji.exe` 或 `onmyoji_future.exe`）。
    ProductionGame,
    /// 仅 `mock-test` 编译特性开启时允许的离线模拟宿主（`zaiji-live-mock.exe`）。
    #[cfg(feature = "mock-test")]
    MockTest,
}

impl AllowedTargetKind {
    /// 大小写不敏感核验进程可执行文件名是否命中受管客户端白名单。
    pub(crate) fn matches_exe_name(self, exe_name: &str) -> bool {
        match self {
            Self::ProductionGame => {
                exe_name.eq_ignore_ascii_case("onmyoji.exe")
                    || exe_name.eq_ignore_ascii_case("onmyoji_future.exe")
            }
            #[cfg(feature = "mock-test")]
            Self::MockTest => exe_name.eq_ignore_ascii_case("zaiji-live-mock.exe"),
        }
    }
}

/// `PROCESS_INFORMATION_CLASS::ProcessMachineTypeInfo` 常量值（Windows 10 1709+ / Windows 11）。
const PROCESS_MACHINE_TYPE_INFO: i32 = 9;

/// Win32 `PROCESS_MACHINE_INFORMATION` 结构体，直接给出进程真实 PE 机器架构（区分 ARM64 与 AMD64 仿真）。
#[repr(C)]
#[derive(Clone, Copy, Default)]
struct ProcessMachineInformation {
    process_machine: u16,
    res0: u16,
    machine_attributes: u32,
}

type GetProcessInformationFn =
    unsafe extern "system" fn(HANDLE, i32, *mut std::ffi::c_void, u32) -> i32;
type IsWow64Process2Fn = unsafe extern "system" fn(HANDLE, *mut u16, *mut u16) -> i32;

/// 从 `IsWow64Process2` 返回的 `(process_machine, native_machine)` 计算有效运行架构码。
pub(crate) fn effective_wow642_machine(process_machine: u16, native_machine: u16) -> u16 {
    if process_machine != 0 {
        process_machine
    } else {
        native_machine
    }
}

/// 判定启动器与目标进程的有效 PE 架构码是否严格一致（未知 `0` 一律视为不可信）。
pub(crate) fn machines_strictly_match(self_machine: u16, target_machine: u16) -> bool {
    self_machine != 0 && self_machine == target_machine
}

// 动态解析已加载 `kernel32.dll` 中的可选高版本 API，不触发磁盘加载。
// SAFETY: `kernel32.dll` 在所有 Win32 进程中常驻加载，`symbol` 为静态 NUL 结尾导出名，`T` 为等宽函数指针。
unsafe fn resolve_kernel32_fn<T>(symbol: &'static std::ffi::CStr) -> Option<T> {
    debug_assert_eq!(size_of::<T>(), size_of::<usize>());
    let k32_name = b"kernel32.dll\0".map(u16::from);
    let k32 = GetModuleHandleW(k32_name.as_ptr());
    if k32.is_null() {
        return None;
    }
    let raw = GetProcAddress(k32, symbol.as_ptr().cast())?;
    Some(transmute_copy(&raw))
}

// 尝试通过 `GetProcessInformation(ProcessMachineTypeInfo)` 获取进程真实 PE 架构码（精确区分 Win11 ARM64 原生与 x64 仿真）。
// SAFETY: `handle` 为有效进程句柄，`info` 按 `ProcessMachineInformation` 精确字节大小传入。
unsafe fn query_exact_process_machine(handle: HANDLE) -> Option<u16> {
    let func: GetProcessInformationFn = resolve_kernel32_fn(c"GetProcessInformation")?;
    let mut info = ProcessMachineInformation::default();
    let ok = func(
        handle,
        PROCESS_MACHINE_TYPE_INFO,
        (&mut info as *mut ProcessMachineInformation).cast(),
        size_of::<ProcessMachineInformation>() as u32,
    );
    (ok != 0 && info.process_machine != 0).then_some(info.process_machine)
}

// 尝试通过 `IsWow64Process2` 查询进程有效运行架构码。
// SAFETY: `handle` 为有效进程句柄，两个 `u16` 输出指针均在栈上有效初始化。
unsafe fn query_wow642_machine(handle: HANDLE) -> Option<u16> {
    let func: IsWow64Process2Fn = resolve_kernel32_fn(c"IsWow64Process2")?;
    let (mut proc_m, mut native_m) = (0u16, 0u16);
    let ok = func(handle, &mut proc_m, &mut native_m);
    let effective = effective_wow642_machine(proc_m, native_m);
    (ok != 0 && effective != 0).then_some(effective)
}

/// 核验当前启动器进程与已打开的目标进程句柄处于完全相同的指令集与位宽架构。
// SAFETY: 调用方保证 `target_handle` 为有效的已打开目标进程句柄；`GetCurrentProcess()` 返回当前进程伪句柄无需关闭。
pub(crate) unsafe fn verify_same_process_arch(target_handle: HANDLE) -> Result<(), String> {
    let self_handle = GetCurrentProcess();
    if let (Some(self_m), Some(target_m)) = (
        query_exact_process_machine(self_handle),
        query_exact_process_machine(target_handle),
    ) {
        if machines_strictly_match(self_m, target_m) {
            return Ok(());
        }
        return Err(format!(
            "目标进程架构（0x{target_m:04x}）与读取器架构（0x{self_m:04x}）不匹配，已停止注入"
        ));
    }
    if let (Some(self_m), Some(target_m)) = (
        query_wow642_machine(self_handle),
        query_wow642_machine(target_handle),
    ) {
        if machines_strictly_match(self_m, target_m) {
            return Ok(());
        }
        return Err(format!(
            "目标进程 WOW64 架构（0x{target_m:04x}）与读取器架构（0x{self_m:04x}）不匹配，已停止注入"
        ));
    }
    let (mut self_wow64, mut target_wow64) = (0i32, 0i32);
    if IsWow64Process(self_handle, &mut self_wow64) == 0
        || IsWow64Process(target_handle, &mut target_wow64) == 0
    {
        return Err(err("核验目标进程位宽"));
    }
    if (self_wow64 != 0) != (target_wow64 != 0) {
        return Err("目标进程与读取器位宽架构不匹配，已停止注入".into());
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::{
        effective_wow642_machine, machines_strictly_match, verify_same_process_arch,
        GetCurrentProcess,
    };

    #[test]
    fn matches_current_process_and_rejects_cross_architecture_combinations() {
        // 自身进程句柄核验必须通过。
        unsafe { verify_same_process_arch(GetCurrentProcess()) }.expect("同进程架构应一致");
        // x86 WOW64 on AMD64/ARM64 取 process_machine (0x014c)，原生进程取 native_machine。
        assert_eq!(effective_wow642_machine(0x014c, 0x8664), 0x014c);
        assert_eq!(effective_wow642_machine(0, 0x8664), 0x8664);
        assert_eq!(effective_wow642_machine(0, 0xaa64), 0xaa64);
        // 仅非零且完全相同的 PE 机器码允许通过（拦截 AMD64 vs ARM64、AMD64 vs I386 及未知 0）。
        assert!(machines_strictly_match(0x8664, 0x8664));
        assert!(!machines_strictly_match(0x8664, 0xaa64));
        assert!(!machines_strictly_match(0x8664, 0x014c));
        assert!(!machines_strictly_match(0, 0));
    }
}
