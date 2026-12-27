// 只读内存诊断探针：支持双客户端名、同句柄三元组身份复核、路径前缀归一化及防重解析点原子输出。
mod args;
mod target_io;

use args::{parse_args, ProbeArgs};
use std::{fs, path::Path};
use target_io::{
    is_supported_game_exe, normalize_win_path, resolve_output_path, safe_write_probe_output,
};
use windows_sys::Win32::Foundation::{
    CloseHandle, FILETIME, HANDLE, INVALID_HANDLE_VALUE, WAIT_TIMEOUT,
};
use windows_sys::Win32::System::Diagnostics::Debug::ReadProcessMemory;
use windows_sys::Win32::System::Diagnostics::ToolHelp::{
    CreateToolhelp32Snapshot, Module32FirstW, Process32FirstW, Process32NextW, MODULEENTRY32W,
    PROCESSENTRY32W, TH32CS_SNAPMODULE, TH32CS_SNAPMODULE32, TH32CS_SNAPPROCESS,
};
use windows_sys::Win32::System::Threading::{
    GetProcessTimes, OpenProcess, QueryFullProcessImageNameW, WaitForSingleObject,
    PROCESS_QUERY_INFORMATION, PROCESS_VM_READ,
};

/// `SYNCHRONIZE` 进程同步访问权限位（用于零等待探测句柄存活态）。
const PROCESS_SYNCHRONIZE: u32 = 0x0010_0000;

/// 当未显式传入 `--pid` 时列举全部阴阳师进程；若多开并存则拒绝盲猜首个 PID。
fn resolve_target_pid(explicit_pid: Option<u32>) -> Result<u32, String> {
    if let Some(pid) = explicit_pid {
        return Ok(pid);
    }
    // SAFETY: 进程快照句柄校验非 INVALID_HANDLE_VALUE 后在返回前由 CloseHandle 释放。
    unsafe {
        let snapshot = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
        if snapshot == INVALID_HANDLE_VALUE {
            return Err(format!("列举进程失败: {}", std::io::Error::last_os_error()));
        }
        let mut entry: PROCESSENTRY32W = std::mem::zeroed();
        entry.dwSize = std::mem::size_of::<PROCESSENTRY32W>() as u32;
        let mut ok = Process32FirstW(snapshot, &mut entry);
        let mut matched = Vec::new();
        while ok != 0 {
            let len = entry
                .szExeFile
                .iter()
                .position(|c| *c == 0)
                .unwrap_or(entry.szExeFile.len());
            if is_supported_game_exe(&String::from_utf16_lossy(&entry.szExeFile[..len])) {
                matched.push(entry.th32ProcessID);
            }
            ok = Process32NextW(snapshot, &mut entry);
        }
        CloseHandle(snapshot);
        match matched.as_slice() {
            [] => Err("未找到游戏进程".into()),
            [single] => Ok(*single),
            _ => Err(format!(
                "检测到 {} 个游戏进程并存，请显式传入 --pid <PID> 避免误触非目标实例",
                matched.len()
            )),
        }
    }
}

/// 在已打开的同一只读句柄上复核进程存活态、可选创建时间、受管客户端名与完整路径。
fn verify_process_handle(
    handle: HANDLE,
    expected_created: Option<u64>,
    expected_image: Option<&str>,
) -> Result<(), String> {
    // SAFETY: handle 为带 SYNCHRONIZE 与 PROCESS_QUERY_INFORMATION 权限的有效进程句柄。
    unsafe {
        if WaitForSingleObject(handle, 0) != WAIT_TIMEOUT {
            return Err("目标进程已退出".into());
        }
        if let Some(exp_created) = expected_created {
            let [mut created, mut exited, mut kernel, mut user] = [FILETIME::default(); 4];
            if GetProcessTimes(handle, &mut created, &mut exited, &mut kernel, &mut user) == 0 {
                return Err(format!(
                    "查询目标进程创建时间失败: {}",
                    std::io::Error::last_os_error()
                ));
            }
            let actual = ((created.dwHighDateTime as u64) << 32) | (created.dwLowDateTime as u64);
            if actual != exp_created {
                return Err("目标进程创建时间与期望不一致（疑似 PID 复用）".into());
            }
        }
    }
    let mut buf = vec![0u16; 32768];
    let mut len = buf.len() as u32;
    // SAFETY: handle 有效，buf 容量按 WCHAR 传入且仅在成功时切片读取。
    let ok = unsafe { QueryFullProcessImageNameW(handle, 0, buf.as_mut_ptr(), &mut len) };
    if ok == 0 {
        return Err(format!(
            "查询目标进程路径失败: {}",
            std::io::Error::last_os_error()
        ));
    }
    let full = String::from_utf16_lossy(&buf[..len as usize]);
    let is_game = Path::new(&full)
        .file_name()
        .and_then(|n| n.to_str())
        .is_some_and(is_supported_game_exe);
    if !is_game {
        return Err(format!("目标进程不是受支持的阴阳师客户端：{full}"));
    }
    if let Some(expected) = expected_image {
        let actual_norm = normalize_win_path(&full);
        let expect_norm = normalize_win_path(expected);
        let same_canonical = matches!(
            (fs::canonicalize(&actual_norm), fs::canonicalize(&expect_norm)),
            (Ok(a), Ok(b)) if a == b
        );
        if !actual_norm.eq_ignore_ascii_case(&expect_norm) && !same_canonical {
            return Err(format!("目标进程路径与期望不一致：{full}"));
        }
    }
    Ok(())
}

/// 对目标进程建立模块快照；遇到模块表加载瞬间的 `ERROR_BAD_LENGTH (24)` 执行有界退避重试。
fn open_module_snapshot_with_retry(pid: u32) -> Result<HANDLE, String> {
    let mut attempts = 0u32;
    loop {
        // SAFETY: CreateToolhelp32Snapshot 仅执行只读模块快照，失败时返回 INVALID_HANDLE_VALUE。
        let snap =
            unsafe { CreateToolhelp32Snapshot(TH32CS_SNAPMODULE | TH32CS_SNAPMODULE32, pid) };
        if snap != INVALID_HANDLE_VALUE {
            return Ok(snap);
        }
        let error = std::io::Error::last_os_error();
        if error.raw_os_error() != Some(24) || attempts >= 20 {
            return Err(format!("读取模块信息失败: {error}"));
        }
        attempts += 1;
        std::thread::sleep(std::time::Duration::from_millis(50));
    }
}

/// 执行只读进程三元组身份与主模块 2 字节 PE 头核对。
fn probe(opts: &ProbeArgs) -> Result<String, String> {
    let pid = resolve_target_pid(opts.pid)?;
    // SAFETY: 仅申请只读查询、内存读取与同步判活权限，所有句柄均在退出前经 CloseHandle 释放。
    unsafe {
        let handle = OpenProcess(
            PROCESS_QUERY_INFORMATION | PROCESS_VM_READ | PROCESS_SYNCHRONIZE,
            0,
            pid,
        );
        if handle.is_null() {
            return Err(format!("打开进程失败: {}", std::io::Error::last_os_error()));
        }
        if let Err(error) = verify_process_handle(
            handle,
            opts.expected_created,
            opts.expected_image.as_deref(),
        ) {
            CloseHandle(handle);
            return Err(error);
        }
        let modules = match open_module_snapshot_with_retry(pid) {
            Ok(snap) => snap,
            Err(error) => {
                CloseHandle(handle);
                return Err(error);
            }
        };
        let mut module: MODULEENTRY32W = std::mem::zeroed();
        module.dwSize = std::mem::size_of::<MODULEENTRY32W>() as u32;
        if Module32FirstW(modules, &mut module) == 0 {
            let e = std::io::Error::last_os_error();
            CloseHandle(modules);
            CloseHandle(handle);
            return Err(format!("读取主模块失败: {e}"));
        }
        let mut buf = [0u8; 2];
        let mut read = 0usize;
        let result = ReadProcessMemory(
            handle,
            module.modBaseAddr.cast(),
            buf.as_mut_ptr().cast(),
            buf.len(),
            &mut read,
        );
        let err = (result == 0).then(std::io::Error::last_os_error);
        CloseHandle(modules);
        CloseHandle(handle);
        if let Some(e) = err {
            return Err(format!("读取内存失败: {e}"));
        }
        if read != 2 || buf != *b"MZ" {
            return Err("读取到的主模块标识不符合预期".into());
        }
        Ok(format!(
            "PID {pid}: 已从游戏主模块读取并验证 2 字节 PE 标识；尚未读取账号数据。"
        ))
    }
}

fn main() -> Result<(), String> {
    let raw_args: Vec<String> = std::env::args().skip(1).collect();
    let parsed = parse_args(&raw_args);
    let out_opt = parsed.as_ref().ok().and_then(|o| o.out.as_deref());
    let output_path = resolve_output_path(out_opt)?;
    let result = parsed
        .and_then(|opts| probe(&opts))
        .unwrap_or_else(|e| format!("失败：{e}"));
    safe_write_probe_output(&output_path, &result)
}
