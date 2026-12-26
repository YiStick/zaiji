//! Windows 真实系统目录查询与 `explorer.exe` 可执行路径核验。

use crate::protocol_utils::is_symlink_or_reparse;
use std::{env, fs, path::PathBuf, ptr};
use windows_sys::{
    Win32::{
        System::{Com::CoTaskMemFree, SystemInformation::GetSystemWindowsDirectoryW},
        UI::Shell::{
            FOLDERID_Profile, FOLDERID_ProgramData, FOLDERID_ProgramFiles,
            FOLDERID_ProgramFilesX86, FOLDERID_Windows, SHGetKnownFolderPath,
        },
    },
    core::GUID,
};

/// 通过 Win32 `GetSystemWindowsDirectoryW` 解析并校验真实 `<WINDIR>\explorer.exe` 绝对路径。
pub(crate) fn resolve_verified_explorer_exe() -> Result<(PathBuf, PathBuf), String> {
    let mut buf = [0_u16; 512];
    // SAFETY: 传入栈上 512 WCHAR 可写缓冲区查询内核真实 Windows 系统目录。
    let len = unsafe { GetSystemWindowsDirectoryW(buf.as_mut_ptr(), buf.len() as u32) };
    if len == 0 || (len as usize) >= buf.len() {
        return Err("无法读取系统 Windows 目录路径。".into());
    }
    let win_dir = PathBuf::from(String::from_utf16_lossy(&buf[..len as usize]));
    let explorer = win_dir.join("explorer.exe");
    let meta = fs::symlink_metadata(&explorer)
        .map_err(|e| format!("无法校验系统资源管理器可执行文件：{e}"))?;
    if !meta.is_file() || is_symlink_or_reparse(&meta) {
        return Err("系统 explorer.exe 校验未通过（非普通实体文件）。".into());
    }
    Ok((win_dir, explorer))
}

fn query_known_folder(id: &GUID) -> Option<String> {
    let mut raw: *mut u16 = ptr::null_mut();
    // SAFETY: `id` 为标准 KnownFolder GUID，成功后返回缓冲区由 `CoTaskMemFree` 释放。
    if unsafe { SHGetKnownFolderPath(id, 0, ptr::null_mut(), &mut raw) } != 0 || raw.is_null() {
        return None;
    }
    // SAFETY: `SHGetKnownFolderPath` 返回以 NUL 结尾的有效宽字符串并在同一块内释放。
    let text = unsafe {
        let mut len = 0_usize;
        while *raw.add(len) != 0 {
            len += 1;
        }
        let s = String::from_utf16_lossy(std::slice::from_raw_parts(raw, len));
        CoTaskMemFree(raw.cast());
        s
    };
    Some(text)
}

fn normalize_prefix(raw: &str) -> String {
    raw.trim_start_matches(r"\\?\")
        .trim_end_matches(['\\', '/'])
        .replace('/', r"\")
        .to_ascii_lowercase()
}

/// 采集不可伪造的真实系统受保护目录小写前缀（Windows、ProgramFiles、ProgramFiles(x86)、ProgramData）。
pub(crate) fn known_protected_system_prefixes() -> Vec<String> {
    let mut out = Vec::new();
    let mut push = |raw: String| {
        let norm = normalize_prefix(&raw);
        if !norm.is_empty() && !out.contains(&norm) {
            out.push(norm);
        }
    };
    if let Ok((win_dir, _)) = resolve_verified_explorer_exe() {
        push(win_dir.to_string_lossy().into_owned());
    }
    for id in [
        &FOLDERID_Windows,
        &FOLDERID_ProgramFiles,
        &FOLDERID_ProgramFilesX86,
        &FOLDERID_ProgramData,
    ] {
        if let Some(p) = query_known_folder(id) {
            push(p);
        }
    }
    for key in [
        "SystemRoot",
        "WINDIR",
        "ProgramFiles",
        "ProgramFiles(x86)",
        "ProgramData",
    ] {
        if let Some(val) = env::var_os(key) {
            push(val.to_string_lossy().into_owned());
        }
    }
    out
}

/// 读取当前用户真实个人配置根目录（`FOLDERID_Profile`）小写前缀，用于阻断跨用户目录越权写入。
pub(crate) fn current_user_profile_prefix() -> Option<String> {
    query_known_folder(&FOLDERID_Profile)
        .or_else(|| env::var_os("USERPROFILE").map(|v| v.to_string_lossy().into_owned()))
        .map(|s| normalize_prefix(&s))
        .filter(|s| !s.is_empty())
}
