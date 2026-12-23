//! 同用户无管理员权限 Win32 PEB 安全只读查询：仅读取工作目录与白名单环境变量键。

use crate::multi_process_identity::inspect_handle;
use crate::multi_process_marker::{
    ENV_ACCOUNT_ID, ENV_APP_DATA, ENV_MODE, ENV_VERSION, ENV_WINDOW_ID,
};
use std::{
    collections::BTreeMap,
    io,
    os::windows::io::{AsRawHandle, FromRawHandle, OwnedHandle},
};
use windows_sys::Win32::{
    Foundation::{ERROR_ACCESS_DENIED, ERROR_INVALID_PARAMETER, WAIT_TIMEOUT},
    System::Threading::{
        IsWow64Process, OpenProcess, PROCESS_QUERY_INFORMATION, PROCESS_VM_READ,
        WaitForSingleObject,
    },
};

#[path = "multi_process_peb_win32.rs"]
mod win32;

/// 仅提取并保留的白名单环境变量键，绝不记录、返回或外传无关环境变量。
const ALLOWED_ENV_KEYS: [&str; 7] = [
    "USERPROFILE",
    "APPDATA",
    ENV_VERSION,
    ENV_APP_DATA,
    ENV_WINDOW_ID,
    ENV_ACCOUNT_ID,
    ENV_MODE,
];
/// `OpenProcess` 等待权限位（`SYNCHRONIZE`），用于在读毕复查进程尚未退出。
const SYNCHRONIZE: u32 = 0x0010_0000;

/// 从目标进程 PEB 安全只读提取的工作目录与白名单环境变量子集。
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct ProcessPebInfo {
    /// 进程当前工作目录（`CurrentDirectory.DosPath`）。
    pub current_dir: Option<String>,
    /// 仅包含白名单键（已规范化为大写）的环境变量映射。
    pub env: BTreeMap<String, String>,
}

/// PEB 只读查证四态结果，严格区分已退出、高权限拒访、异架构与读取失败。
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum PebReadOutcome {
    /// 成功完成身份核验与 PEB 白名单读取。
    Ok(ProcessPebInfo),
    /// 目标进程已退出或 PID 已复用为其他进程。
    Exited,
    /// 当前无管理员权限且目标为高完整性进程，无法只读查证。
    AccessDenied,
    /// 目标进程为 32 位 WOW64 架构，跳过 x64 PEB 偏移解析。
    UnsupportedArch,
    /// 其他系统调用读取失败。
    Failed(String),
}

/// 从 UTF-16LE 双空终止环境块中解析仅属于白名单的环境变量键值。
pub(crate) fn parse_whitelisted_env(utf16: &[u16]) -> BTreeMap<String, String> {
    let mut result = BTreeMap::new();
    let mut cursor = 0;
    while cursor < utf16.len() {
        let Some(offset) = utf16[cursor..].iter().position(|&unit| unit == 0) else {
            break;
        };
        if offset == 0 {
            break;
        }
        let entry = String::from_utf16_lossy(&utf16[cursor..cursor + offset]);
        cursor += offset + 1;
        if let Some((key, value)) = entry.split_once('=')
            && !key.is_empty()
        {
            let upper = key.to_ascii_uppercase();
            if ALLOWED_ENV_KEYS.contains(&upper.as_str()) {
                result.insert(upper, value.to_owned());
            }
        }
    }
    result
}

/// 在同一只读句柄上复核目标进程身份（创建时间 + 路径），再读取 PEB 工作目录与白名单环境变量。
pub fn inspect_peb(pid: u32, expected_created: u64, expected_image: &str) -> PebReadOutcome {
    // SAFETY: 仅申请只读查询、内存只读与等待权限，绝不修改或终止目标进程。
    let raw = unsafe {
        OpenProcess(
            PROCESS_QUERY_INFORMATION | PROCESS_VM_READ | SYNCHRONIZE,
            0,
            pid,
        )
    };
    if raw.is_null() {
        let error = io::Error::last_os_error();
        return match error.raw_os_error() {
            Some(code) if code == ERROR_INVALID_PARAMETER as i32 => PebReadOutcome::Exited,
            Some(code) if code == ERROR_ACCESS_DENIED as i32 => PebReadOutcome::AccessDenied,
            _ => PebReadOutcome::Failed(format!("无法打开进程进行只读查证：{error}")),
        };
    }
    // SAFETY: raw 为本次唯一持有的有效 Win32 句柄，由 OwnedHandle 在作用域结束时释放。
    let handle = unsafe { OwnedHandle::from_raw_handle(raw) };
    // SAFETY: handle 在整个只读核验期间保持有效。
    match unsafe { inspect_handle(handle.as_raw_handle()) } {
        Ok(Some(id)) if id.matches(expected_created, expected_image) => {}
        Ok(_) => return PebReadOutcome::Exited,
        Err(error) => return PebReadOutcome::Failed(format!("无法复核进程身份：{error:?}")),
    }
    let mut is_wow64 = 0_i32;
    // SAFETY: handle 具备查询权限，is_wow64 为有效输出指针。
    if unsafe { IsWow64Process(handle.as_raw_handle(), &mut is_wow64) } == 0 {
        return PebReadOutcome::Failed(format!("无法核实进程位数：{}", io::Error::last_os_error()));
    }
    if is_wow64 != 0 {
        return PebReadOutcome::UnsupportedArch;
    }
    let mut pbi = win32::ProcessBasicInformation {
        exit_status: 0,
        _pad0: 0,
        peb_base_address: 0,
        affinity_mask: 0,
        base_priority: 0,
        _pad1: 0,
        unique_process_id: 0,
        inherited_from_unique_process_id: 0,
    };
    let mut ret_len = 0_u32;
    // SAFETY: 传入 ProcessBasicInformation (0) 与匹配大小的可写缓冲区。
    let status = unsafe {
        win32::NtQueryInformationProcess(
            handle.as_raw_handle(),
            0,
            (&mut pbi as *mut win32::ProcessBasicInformation).cast(),
            std::mem::size_of::<win32::ProcessBasicInformation>() as u32,
            &mut ret_len,
        )
    };
    if status < 0 || pbi.peb_base_address == 0 {
        return PebReadOutcome::Failed(format!("查询进程基本信息失败（NTSTATUS={status:#x}）。"));
    }
    let params_ptr = match win32::read_remote_usize(
        handle.as_raw_handle(),
        pbi.peb_base_address
            .saturating_add(win32::PEB_PROCESS_PARAMETERS_OFFSET),
    ) {
        Ok(ptr) if ptr != 0 => ptr,
        Ok(_) => return PebReadOutcome::Failed("进程参数块指针为空。".into()),
        Err(error) => return PebReadOutcome::Failed(error),
    };
    let current_dir = match win32::read_unicode_string(
        handle.as_raw_handle(),
        params_ptr.saturating_add(win32::PARAMS_CURRENT_DIR_OFFSET),
    ) {
        Ok(dir) => dir,
        Err(error) => return PebReadOutcome::Failed(error),
    };
    let env_ptr = match win32::read_remote_usize(
        handle.as_raw_handle(),
        params_ptr.saturating_add(win32::PARAMS_ENVIRONMENT_OFFSET),
    ) {
        Ok(ptr) => ptr,
        Err(error) => return PebReadOutcome::Failed(error),
    };
    let env_size = win32::read_remote_usize(
        handle.as_raw_handle(),
        params_ptr.saturating_add(win32::PARAMS_ENVIRONMENT_SIZE_OFFSET),
    )
    .unwrap_or(0);
    let env = match win32::read_environment(
        handle.as_raw_handle(),
        env_ptr,
        env_size,
        parse_whitelisted_env,
    ) {
        Ok(env) => env,
        Err(error) => return PebReadOutcome::Failed(error),
    };
    // SAFETY: handle 持有 SYNCHRONIZE 权限，零超时确认读取期间进程未退出。
    if unsafe { WaitForSingleObject(handle.as_raw_handle(), 0) } != WAIT_TIMEOUT {
        return PebReadOutcome::Exited;
    }
    PebReadOutcome::Ok(ProcessPebInfo { current_dir, env })
}

#[cfg(test)]
#[path = "multi_process_peb_tests.rs"]
mod tests;
