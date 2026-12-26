// 历史只读诊断探针：核对目标进程完整路径、多开无歧义 PID 并带退避读取主模块 2 字节 PE 标识。
mod args;

use args::{parse_args, ProbeArgs};
use std::path::Path;
use windows_sys::Win32::Foundation::{CloseHandle, HANDLE, INVALID_HANDLE_VALUE};
use windows_sys::Win32::System::Diagnostics::Debug::ReadProcessMemory;
use windows_sys::Win32::System::Diagnostics::ToolHelp::{
    CreateToolhelp32Snapshot, Module32FirstW, Process32FirstW, Process32NextW, MODULEENTRY32W,
    PROCESSENTRY32W, TH32CS_SNAPMODULE, TH32CS_SNAPMODULE32, TH32CS_SNAPPROCESS,
};
use windows_sys::Win32::System::Threading::{
    OpenProcess, QueryFullProcessImageNameW, PROCESS_QUERY_INFORMATION, PROCESS_VM_READ,
};

/// 当未显式传入 `--pid` 时列举全部 `onmyoji.exe`；若多开并存则拒绝盲猜首个 PID。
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
            if String::from_utf16_lossy(&entry.szExeFile[..len]).eq_ignore_ascii_case("onmyoji.exe")
            {
                matched.push(entry.th32ProcessID);
            }
            ok = Process32NextW(snapshot, &mut entry);
        }
        CloseHandle(snapshot);
        match matched.as_slice() {
            [] => Err("未找到游戏进程".into()),
            [single] => Ok(*single),
            _ => Err(format!(
                "检测到 {} 个 onmyoji.exe 并存，请显式传入 --pid <PID> 避免误触非目标实例",
                matched.len()
            )),
        }
    }
}

/// 在已打开的只读句柄上核验可执行文件名与可选的完整路径期望。
fn verify_process_image(handle: HANDLE, expected_image: Option<&str>) -> Result<(), String> {
    let mut buf = vec![0u16; 32768];
    let mut len = buf.len() as u32;
    // SAFETY: handle 为已打开的有效进程句柄，buf 容量按 WCHAR 传入且仅在成功时切片读取。
    let ok = unsafe { QueryFullProcessImageNameW(handle, 0, buf.as_mut_ptr(), &mut len) };
    if ok == 0 {
        return Err(format!(
            "查询目标进程路径失败: {}",
            std::io::Error::last_os_error()
        ));
    }
    let full = String::from_utf16_lossy(&buf[..len as usize]);
    let is_onmyoji = Path::new(&full)
        .file_name()
        .and_then(|n| n.to_str())
        .is_some_and(|n| n.eq_ignore_ascii_case("onmyoji.exe"));
    if !is_onmyoji {
        return Err(format!("目标进程不是 onmyoji.exe：{full}"));
    }
    if let Some(expected) = expected_image {
        let actual_norm = full.trim_start_matches(r"\\?\").replace('/', "\\");
        let expect_norm = expected.trim_start_matches(r"\\?\").replace('/', "\\");
        if !actual_norm.eq_ignore_ascii_case(&expect_norm) {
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

/// 执行只读进程身份与主模块 2 字节 PE 头核对。
fn probe(opts: &ProbeArgs) -> Result<String, String> {
    let pid = resolve_target_pid(opts.pid)?;
    // SAFETY: 仅申请只读查询与内存读取权限，所有句柄均在退出前经 CloseHandle 释放。
    unsafe {
        let handle = OpenProcess(PROCESS_QUERY_INFORMATION | PROCESS_VM_READ, 0, pid);
        if handle.is_null() {
            return Err(format!("打开进程失败: {}", std::io::Error::last_os_error()));
        }
        if let Err(error) = verify_process_image(handle, opts.expected_image.as_deref()) {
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
    let result = parse_args(&raw_args)
        .and_then(|opts| probe(&opts))
        .unwrap_or_else(|e| format!("失败：{e}"));
    let executable =
        std::env::current_exe().map_err(|error| format!("无法定位诊断程序：{error}"))?;
    let directory = executable.parent().ok_or("诊断程序缺少有效目录")?;
    let output = directory.join("memory-probe-result.txt");
    std::fs::write(output, result).map_err(|error| format!("无法写入诊断结果：{error}"))
}
