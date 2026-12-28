// 只读内存诊断探针：支持双客户端名、同句柄 SYNCHRONIZE 判活、非哨兵 FileId 身份复核与同句柄 K32EnumProcessModulesEx 取基址。
mod args;
mod target_io;

use args::{parse_args, ProbeArgs};
use std::{mem::size_of, path::Path, ptr};
#[rustfmt::skip]
use target_io::{is_supported_game_exe, normalize_win_path, read_plain_file_id, resolve_output_path, safe_write_probe_output};
#[rustfmt::skip]
use windows_sys::Win32::{
    Foundation::{CloseHandle, FILETIME, HANDLE, INVALID_HANDLE_VALUE, WAIT_TIMEOUT},
    System::{
        Diagnostics::{Debug::ReadProcessMemory, ToolHelp::{CreateToolhelp32Snapshot, PROCESSENTRY32W, Process32FirstW, Process32NextW, TH32CS_SNAPPROCESS}},
        Threading::{GetProcessTimes, OpenProcess, PROCESS_QUERY_INFORMATION, PROCESS_VM_READ, QueryFullProcessImageNameW, WaitForSingleObject},
    },
};

const PROCESS_SYNCHRONIZE: u32 = 0x0010_0000;
const LIST_MODULES_DEFAULT: u32 = 0x00;

// SAFETY: 链接 Windows kernel32.dll 稳定导出的 K32EnumProcessModulesEx，签名与 Win32 SDK ABI 一致。
#[link(name = "kernel32")]
#[rustfmt::skip]
unsafe extern "system" {
    fn K32EnumProcessModulesEx(h_process: HANDLE, lph_module: *mut *mut core::ffi::c_void, cb: u32, lpcb_needed: *mut u32, dw_filter_flag: u32) -> i32;
}

/// 当未显式传入 `--pid` 时列举全部阴阳师进程；若多开并存则拒绝盲猜首个 PID。
#[rustfmt::skip]
fn resolve_target_pid(explicit_pid: Option<u32>) -> Result<u32, String> {
    if let Some(pid) = explicit_pid { return Ok(pid); }
    // SAFETY: 进程快照句柄校验非 INVALID_HANDLE_VALUE 后在返回前由 CloseHandle 释放。
    unsafe {
        let snapshot = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
        if snapshot == INVALID_HANDLE_VALUE { return Err(format!("列举进程失败: {}", std::io::Error::last_os_error())); }
        let mut entry: PROCESSENTRY32W = std::mem::zeroed();
        entry.dwSize = size_of::<PROCESSENTRY32W>() as u32;
        let (mut ok, mut matched) = (Process32FirstW(snapshot, &mut entry), Vec::new());
        while ok != 0 {
            let len = entry.szExeFile.iter().position(|c| *c == 0).unwrap_or(entry.szExeFile.len());
            if is_supported_game_exe(&String::from_utf16_lossy(&entry.szExeFile[..len])) { matched.push(entry.th32ProcessID); }
            ok = Process32NextW(snapshot, &mut entry);
        }
        CloseHandle(snapshot);
        match matched.as_slice() {
            [] => Err("未找到游戏进程".into()),
            [single] => Ok(*single),
            _ => Err(format!("检测到 {} 个游戏进程并存，请显式传入 --pid <PID> 避免误触非目标实例", matched.len())),
        }
    }
}

/// 在已打开的同一只读句柄上复核进程存活态、可选创建时间、受管客户端名与非哨兵内核 `ProbeFileId`。
#[rustfmt::skip]
fn verify_process_handle(handle: HANDLE, expected_created: Option<u64>, expected_image: Option<&str>) -> Result<(), String> {
    // SAFETY: handle 为带 SYNCHRONIZE 与 PROCESS_QUERY_INFORMATION 权限的有效进程句柄。
    unsafe {
        if WaitForSingleObject(handle, 0) != WAIT_TIMEOUT { return Err("目标进程已退出".into()); }
        if let Some(exp_created) = expected_created {
            let [mut created, mut exited, mut kernel, mut user] = [FILETIME::default(); 4];
            if GetProcessTimes(handle, &mut created, &mut exited, &mut kernel, &mut user) == 0 {
                return Err(format!("查询目标进程创建时间失败: {}", std::io::Error::last_os_error()));
            }
            let actual = ((created.dwHighDateTime as u64) << 32) | (created.dwLowDateTime as u64);
            if actual != exp_created { return Err("目标进程创建时间与期望不一致（疑似 PID 复用）".into()); }
        }
    }
    let (mut buf, mut len) = (vec![0u16; 32768], 32768_u32);
    // SAFETY: handle 有效，buf 容量按 WCHAR 传入且仅在成功时切片读取。
    if unsafe { QueryFullProcessImageNameW(handle, 0, buf.as_mut_ptr(), &mut len) } == 0 {
        return Err(format!("查询目标进程路径失败: {}", std::io::Error::last_os_error()));
    }
    let full = String::from_utf16_lossy(&buf[..len as usize]);
    let norm_actual = normalize_win_path(&full);
    if !Path::new(&norm_actual).file_name().and_then(|n| n.to_str()).is_some_and(is_supported_game_exe) {
        return Err(format!("目标进程不是受支持的阴阳师客户端：{full}"));
    }
    if let Some(expected) = expected_image {
        let same_id = matches!((read_plain_file_id(&norm_actual), read_plain_file_id(expected)), (Some(a), Some(b)) if a == b);
        if !same_id { return Err(format!("目标进程映像 FileId 与期望不一致：{full}")); }
    }
    Ok(())
}

/// 在已验证三元组的同一进程句柄上直接通过 `K32EnumProcessModulesEx` 获取主模块基址（零二次 PID 快照 TOCTOU）。
#[rustfmt::skip]
fn query_main_module_on_handle(handle: HANDLE) -> Result<*const core::ffi::c_void, String> {
    for attempt in 0..20 {
        let (mut main_mod, mut needed) = (ptr::null_mut(), 0_u32);
        // SAFETY: 在同一只读进程句柄上枚举首模块句柄（主模块加载基址）。
        let ok = unsafe { K32EnumProcessModulesEx(handle, &raw mut main_mod, size_of::<*mut core::ffi::c_void>() as u32, &raw mut needed, LIST_MODULES_DEFAULT) };
        if ok != 0 && !main_mod.is_null() { return Ok(main_mod.cast_const()); }
        if attempt < 19 { std::thread::sleep(std::time::Duration::from_millis(50)); continue; }
        return Err(format!("读取模块基址失败: {}", std::io::Error::last_os_error()));
    }
    Err("读取模块基址失败: 模块表持续繁忙".into())
}

/// 执行只读进程三元组身份与主模块 2 字节 PE 头核对。
#[rustfmt::skip]
fn probe(opts: &ProbeArgs) -> Result<String, String> {
    let pid = resolve_target_pid(opts.pid)?;
    // SAFETY: 仅申请只读查询、内存读取与同步判活权限，句柄在返回前经 CloseHandle 释放。
    unsafe {
        let handle = OpenProcess(PROCESS_QUERY_INFORMATION | PROCESS_VM_READ | PROCESS_SYNCHRONIZE, 0, pid);
        if handle.is_null() { return Err(format!("打开进程失败: {}", std::io::Error::last_os_error())); }
        let outcome = verify_process_handle(handle, opts.expected_created, opts.expected_image.as_deref())
            .and_then(|()| query_main_module_on_handle(handle))
            .and_then(|base| {
                let (mut buf, mut read) = ([0u8; 2], 0usize);
                if ReadProcessMemory(handle, base, buf.as_mut_ptr().cast(), buf.len(), &mut read) == 0 {
                    return Err(format!("读取内存失败: {}", std::io::Error::last_os_error()));
                }
                (read == 2 && buf == *b"MZ")
                    .then(|| format!("PID {pid}: 已从游戏主模块读取并验证 2 字节 PE 标识；尚未读取账号数据。"))
                    .ok_or_else(|| "读取到的主模块标识不符合预期".to_string())
            });
        CloseHandle(handle);
        outcome
    }
}

fn main() -> Result<(), String> {
    let raw_args: Vec<String> = std::env::args().skip(1).collect();
    let parsed = parse_args(&raw_args);
    let output_path = resolve_output_path(parsed.as_ref().ok().and_then(|o| o.out.as_deref()))?;
    let result = parsed
        .and_then(|opts| probe(&opts))
        .unwrap_or_else(|e| format!("失败：{e}"));
    safe_write_probe_output(&output_path, &result)
}
