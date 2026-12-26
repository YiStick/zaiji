// 校验进程编号、已打开句柄身份与受信任官方读取 DLL 完整性，防 PID 复用与任意 DLL 注入。
use crate::bridge::err;
use std::{
    fs::{self, File, OpenOptions},
    io::Read,
    os::windows::fs::{MetadataExt, OpenOptionsExt},
    path::{Path, PathBuf},
};
use windows_sys::Win32::Foundation::{CloseHandle, FILETIME, HANDLE, INVALID_HANDLE_VALUE};
use windows_sys::Win32::System::Diagnostics::ToolHelp::{
    CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W, TH32CS_SNAPPROCESS,
};
use windows_sys::Win32::System::Threading::{
    GetProcessTimes, IsWow64Process, QueryFullProcessImageNameW,
};

/// 目标进程三重核验期望身份（程序名必选，创建时间与完整路径由调用方传入时强制比对）。
#[derive(Clone, Debug)]
pub(crate) struct TargetExpectation<'a> {
    pub(crate) name: &'a str,
    pub(crate) created: Option<u64>,
    pub(crate) image: Option<&'a str>,
}

/// Windows 重解析点属性位（`FILE_ATTRIBUTE_REPARSE_POINT`）。
const FILE_ATTRIBUTE_REPARSE_POINT: u32 = 0x400;
/// 仅允许其他进程只读共享（`FILE_SHARE_READ`），锁定校验通过的 DLL 防止 TOCTOU 替换。
const FILE_SHARE_READ_ONLY: u32 = 1;
/// 唯一允许提权启动器加载的官方读取代理库基名白名单。
const ALLOWED_AGENT_STEMS: &[&str] = &[
    "zaiji_live_agent_v1",
    "zaiji_identity_agent_v1",
    "zaiji_location_agent_v1",
];

// 检查 pid 对应的进程名是否为 expected；不匹配时快速返回错误。
// SAFETY: 进程快照句柄校验非 INVALID_HANDLE_VALUE 后在返回前由 CloseHandle 释放，PROCESSENTRY32W.dwSize 已初始化。
pub(crate) unsafe fn validate_pid(pid: u32, expected: &str) -> Result<(), String> {
    let snap = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
    if snap == INVALID_HANDLE_VALUE {
        return Err(err("枚举进程"));
    }
    let mut e: PROCESSENTRY32W = std::mem::zeroed();
    e.dwSize = std::mem::size_of::<PROCESSENTRY32W>() as u32;
    let mut ok = Process32FirstW(snap, &mut e);
    let mut valid = false;
    while ok != 0 {
        if e.th32ProcessID == pid {
            let n = e
                .szExeFile
                .iter()
                .position(|c| *c == 0)
                .unwrap_or(e.szExeFile.len());
            valid = String::from_utf16_lossy(&e.szExeFile[..n]).eq_ignore_ascii_case(expected);
            break;
        }
        ok = Process32NextW(snap, &mut e);
    }
    CloseHandle(snap);
    if valid {
        Ok(())
    } else {
        Err("指定进程不是 onmyoji.exe 或已退出".into())
    }
}

/// 在已打开的目标进程句柄上执行三重身份核验（存活/创建时间/完整路径）及架构位宽核验，消除 PID 复用与架构错配。
// SAFETY: 调用方传入有效的已打开进程句柄 handle，所有输出缓冲区均在栈或 Vec 上按实际容量初始化且不夺取句柄所有权。
pub(crate) unsafe fn validate_open_handle(
    handle: HANDLE,
    target: &TargetExpectation<'_>,
) -> Result<(), String> {
    let (mut created, mut exited, mut kernel, mut user) = (
        FILETIME::default(),
        FILETIME::default(),
        FILETIME::default(),
        FILETIME::default(),
    );
    if GetProcessTimes(handle, &mut created, &mut exited, &mut kernel, &mut user) == 0 {
        return Err(err("核验目标进程创建时间"));
    }
    if exited.dwHighDateTime != 0 || exited.dwLowDateTime != 0 {
        return Err("目标进程已退出，已停止注入".into());
    }
    let created_u64 = ((created.dwHighDateTime as u64) << 32) | (created.dwLowDateTime as u64);
    if let Some(expected_created) = target.created {
        if created_u64 != expected_created {
            return Err("目标进程创建时间与期望不一致（疑似 PID 复用），已停止注入".into());
        }
    }
    let mut is_wow64: i32 = 0;
    if IsWow64Process(handle, &mut is_wow64) == 0 {
        return Err(err("核验目标进程位宽"));
    }
    if cfg!(target_pointer_width = "64") && is_wow64 != 0 {
        return Err("目标进程为 32 位架构，与 64 位读取器位宽不匹配，已停止注入".into());
    }
    let mut image = vec![0_u16; 32768];
    let mut len = image.len() as u32;
    if QueryFullProcessImageNameW(handle, 0, image.as_mut_ptr(), &mut len) == 0 {
        return Err(err("核验目标进程路径"));
    }
    let full = String::from_utf16_lossy(&image[..len as usize]);
    if let Some(expected_image) = target.image {
        let actual_norm = full.trim_start_matches(r"\\?\").replace('/', "\\");
        let expect_norm = expected_image
            .trim_start_matches(r"\\?\")
            .replace('/', "\\");
        if !actual_norm.eq_ignore_ascii_case(&expect_norm) {
            let is_plain_file = |p: &Path| {
                fs::symlink_metadata(p).is_ok_and(|m| {
                    m.is_file() && (m.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT) == 0
                })
            };
            let (pa, pb) = (Path::new(&full), Path::new(expected_image));
            let same_canonical = is_plain_file(pa)
                && is_plain_file(pb)
                && matches!((fs::canonicalize(pa), fs::canonicalize(pb)), (Ok(a), Ok(b)) if a == b);
            if !same_canonical {
                return Err("目标进程完整路径与期望不一致，已停止注入".into());
            }
        }
    }
    let matched = Path::new(&full)
        .file_name()
        .and_then(|name| name.to_str())
        .is_some_and(|name| name.eq_ignore_ascii_case(target.name));
    if matched {
        Ok(())
    } else {
        Err("指定进程不是 onmyoji.exe 或已退出".into())
    }
}

/// 解析合法官方读取库基名，支持原名 `<stem>.dll` 或哈希运行副本 `<stem>-<64位小写十六进制>.dll`。
fn match_allowed_stem(file_name: &str) -> Option<&'static str> {
    let stem = file_name.strip_suffix(".dll")?;
    for &allowed in ALLOWED_AGENT_STEMS {
        if stem.eq_ignore_ascii_case(allowed) {
            return Some(allowed);
        }
        if let Some(rest) = stem.strip_prefix(allowed).and_then(|s| s.strip_prefix('-')) {
            if rest.len() == 64
                && rest
                    .bytes()
                    .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
            {
                return Some(allowed);
            }
        }
    }
    None
}

/// 校验待注入 DLL 非重解析点、命中官方白名单，且与启动器同目录官方 DLL 逐字节一致；返回只读锁句柄防 TOCTOU。
pub(crate) fn verify_trusted_dll(dll: &Path) -> Result<(PathBuf, File), String> {
    let meta = fs::symlink_metadata(dll).map_err(|e| format!("桥接 DLL 路径无效: {e}"))?;
    if !meta.is_file() || (meta.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT) != 0 {
        return Err("桥接 DLL 必须是普通实体文件，拒绝符号链接或重解析点".into());
    }
    let canonical = fs::canonicalize(dll).map_err(|e| format!("桥接 DLL 路径无效: {e}"))?;
    let name = canonical
        .file_name()
        .and_then(|n| n.to_str())
        .ok_or("桥接 DLL 文件名无效")?;
    let stem = match_allowed_stem(name).ok_or("桥接 DLL 不在官方白名单内，已拒绝加载")?;
    let launcher_exe = std::env::current_exe().map_err(|e| format!("无法定位启动器路径: {e}"))?;
    let official_path = launcher_exe
        .parent()
        .ok_or("启动器目录无效")?
        .join(format!("{stem}.dll"));
    let official_meta =
        fs::symlink_metadata(&official_path).map_err(|e| format!("缺少同级官方读取组件: {e}"))?;
    if !official_meta.is_file()
        || (official_meta.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT) != 0
    {
        return Err("同级官方读取组件不是实体文件".into());
    }
    let mut locked = OpenOptions::new()
        .read(true)
        .share_mode(FILE_SHARE_READ_ONLY)
        .open(&canonical)
        .map_err(|e| format!("无法锁定待加载桥接 DLL: {e}"))?;
    let mut target_bytes = Vec::new();
    locked
        .read_to_end(&mut target_bytes)
        .map_err(|e| format!("读取待加载桥接 DLL 失败: {e}"))?;
    let official_bytes =
        fs::read(&official_path).map_err(|e| format!("读取同级官方读取组件失败: {e}"))?;
    if official_bytes.is_empty() || target_bytes != official_bytes {
        return Err("桥接 DLL 与同级官方组件校验不一致，已拒绝加载".into());
    }
    Ok((canonical, locked))
}
