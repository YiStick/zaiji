//! Windows 特权边界安全基元：受保护管理员独占写 NTFS DACL 目录创建与系统路径重导出。

#[path = "win_system_paths.rs"]
mod system_paths;
#[path = "win_token_sid.rs"]
mod token_sid;

pub(crate) use system_paths::{
    current_user_profile_prefix, known_protected_system_prefixes, resolve_verified_explorer_exe,
};
use token_sid::{LocalMemGuard, is_current_process_elevated};
#[cfg(test)]
use token_sid::{build_admin_locked_sddl, current_process_user_sid_string};

use crate::protocol_utils::{is_forbidden_ancestor_reparse, is_symlink_or_reparse};
use std::{
    ffi::OsStr,
    fs,
    io::ErrorKind,
    os::windows::ffi::OsStrExt,
    path::{Component, Path},
    ptr,
};
use windows_sys::Win32::Security::{
    ACL,
    Authorization::{
        ConvertStringSecurityDescriptorToSecurityDescriptorW, SDDL_REVISION_1, SE_FILE_OBJECT,
        SetNamedSecurityInfoW,
    },
    DACL_SECURITY_INFORMATION, GetSecurityDescriptorDacl, PROTECTED_DACL_SECURITY_INFORMATION,
    PSECURITY_DESCRIPTOR,
};

/// 逐级校验祖先链无受禁重解析点后创建实体目录，并施加禁用继承的管理员独占写 NTFS DACL。
pub(crate) fn ensure_admin_locked_dir(
    path: &Path,
    allow_users_read_exec: bool,
) -> Result<(), String> {
    let raw = path.to_string_lossy();
    if raw.starts_with(r"\\") || raw.starts_with("//") || !path.is_absolute() {
        return Err("受保护暂存目录必须为本地磁盘绝对路径。".into());
    }
    if path
        .components()
        .any(|c| matches!(c, Component::ParentDir | Component::CurDir))
    {
        return Err("受保护暂存目录路径不允许包含相对跳转段。".into());
    }
    let mut ancestors: Vec<&Path> = path.ancestors().collect();
    ancestors.reverse();
    for (idx, current) in ancestors.iter().enumerate() {
        let text = current.to_string_lossy();
        if text.trim_end_matches(['\\', '/']).len() <= 3 {
            continue;
        }
        let is_leaf = idx + 1 == ancestors.len();
        match fs::symlink_metadata(current) {
            Ok(meta) => {
                let forbidden = if is_leaf {
                    is_symlink_or_reparse(&meta)
                } else {
                    is_forbidden_ancestor_reparse(current, &meta)
                };
                if forbidden || !meta.is_dir() {
                    return Err(format!(
                        "受保护目录路径包含符号链接、联接或非目录节点：{}",
                        current.display()
                    ));
                }
            }
            Err(err) if err.kind() == ErrorKind::NotFound => {
                if let Err(create_err) = fs::create_dir(current)
                    && create_err.kind() != ErrorKind::AlreadyExists
                {
                    return Err(format!(
                        "创建受保护目录失败（{}）：{create_err}",
                        current.display()
                    ));
                }
                let meta = fs::symlink_metadata(current)
                    .map_err(|e| format!("复核新建受保护目录失败：{e}"))?;
                if is_symlink_or_reparse(&meta) || !meta.is_dir() {
                    return Err("新建受保护目录被重解析点抢占，已中止操作。".into());
                }
            }
            Err(err) => {
                return Err(format!(
                    "访问受保护目录祖先失败（{}）：{err}",
                    current.display()
                ));
            }
        }
    }
    let elevated = is_current_process_elevated();
    let dev_sid = (!elevated)
        .then(token_sid::current_process_user_sid_string)
        .flatten();
    apply_protected_dacl(
        path,
        &token_sid::build_admin_locked_sddl(elevated, allow_users_read_exec, dev_sid.as_deref()),
    )
}

fn apply_protected_dacl(path: &Path, sddl: &str) -> Result<(), String> {
    let wide_sddl: Vec<u16> = OsStr::new(sddl).encode_wide().chain(Some(0)).collect();
    let mut sd: PSECURITY_DESCRIPTOR = ptr::null_mut();
    // SAFETY: `wide_sddl` 为以 NUL 结尾的有效 SDDL 宽字符串，成功返回的 `sd` 由 `LocalMemGuard` 释放。
    let ok = unsafe {
        ConvertStringSecurityDescriptorToSecurityDescriptorW(
            wide_sddl.as_ptr(),
            SDDL_REVISION_1,
            &mut sd,
            ptr::null_mut(),
        )
    };
    if ok == 0 || sd.is_null() {
        return Err(format!(
            "解析受保护目录安全描述符失败：{}",
            std::io::Error::last_os_error()
        ));
    }
    let _sd_guard = LocalMemGuard(sd);
    let (mut present, mut defaulted) = (0_i32, 0_i32);
    let mut dacl: *mut ACL = ptr::null_mut();
    // SAFETY: `sd` 已由系统成功构造，提取其内部 DACL 指针（生命周期受 `_sd_guard` 保护）。
    if unsafe { GetSecurityDescriptorDacl(sd, &mut present, &mut dacl, &mut defaulted) } == 0
        || present == 0
        || dacl.is_null()
    {
        return Err("受保护目录安全描述符缺少有效 DACL。".into());
    }
    let mut wide_path: Vec<u16> = path.as_os_str().encode_wide().chain(Some(0)).collect();
    // SAFETY: `wide_path` 为可写 NUL 结尾路径缓冲，`dacl` 在 `_sd_guard` 存活期内有效。
    let status = unsafe {
        SetNamedSecurityInfoW(
            wide_path.as_mut_ptr(),
            SE_FILE_OBJECT,
            DACL_SECURITY_INFORMATION | PROTECTED_DACL_SECURITY_INFORMATION,
            ptr::null_mut(),
            ptr::null_mut(),
            dacl,
            ptr::null_mut(),
        )
    };
    if status != 0 {
        return Err(format!(
            "锁定暂存目录 NTFS DACL 失败（Win32 错误码 {status}）。"
        ));
    }
    Ok(())
}

#[cfg(test)]
#[path = "win_security_tests.rs"]
mod tests;
