//! Windows 进程提权态（`TokenElevation`）检测、当前用户 SID 读取与受保护 SDDL 安全描述符解析。

use std::{ffi::OsStr, os::windows::ffi::OsStrExt, ptr};
use windows_sys::Win32::{
    Foundation::{CloseHandle, HANDLE, HLOCAL, LocalFree},
    Security::{
        ACL,
        Authorization::{
            ConvertSidToStringSidW, ConvertStringSecurityDescriptorToSecurityDescriptorW,
            SDDL_REVISION_1,
        },
        DACL_SECURITY_INFORMATION, GetSecurityDescriptorDacl, GetSecurityDescriptorOwner,
        GetSecurityDescriptorSacl, GetTokenInformation, LABEL_SECURITY_INFORMATION,
        OWNER_SECURITY_INFORMATION, PROTECTED_DACL_SECURITY_INFORMATION, PSECURITY_DESCRIPTOR,
        PSID, TOKEN_ELEVATION, TOKEN_QUERY, TOKEN_USER, TokenElevation, TokenUser,
    },
    System::Threading::{GetCurrentProcess, OpenProcessToken},
};

/// Win32 `LocalAlloc` 分配内存（如 SDDL 安全描述符或 SID 宽串）的 RAII 自动释放守卫。
pub(super) struct LocalMemGuard(pub(super) *mut core::ffi::c_void);

impl Drop for LocalMemGuard {
    fn drop(&mut self) {
        if !self.0.is_null() {
            // SAFETY: `self.0` 由 Win32 SDDL/SID 转换函数分配，离开作用域时仅通过 `LocalFree` 释放一次。
            unsafe {
                LocalFree(self.0 as HLOCAL);
            }
        }
    }
}

/// Win32 进程或线程访问令牌句柄（`OpenProcessToken` / `OpenThreadToken`）的 RAII 自动关闭守卫。
pub(super) struct HandleGuard(pub(super) HANDLE);

impl Drop for HandleGuard {
    fn drop(&mut self) {
        if !self.0.is_null() {
            // SAFETY: `self.0` 由 `OpenProcessToken` 或 `OpenThreadToken` 成功打开，离开作用域时独占关闭一次。
            unsafe {
                CloseHandle(self.0);
            }
        }
    }
}

/// 按指定访问掩码打开当前进程自身的主访问令牌句柄。
pub(super) fn open_self_token(access: u32) -> Option<HandleGuard> {
    let mut token: HANDLE = ptr::null_mut();
    // SAFETY: 打开当前进程自身的访问令牌句柄，成功后交由 `HandleGuard` 自动关闭。
    let ok = unsafe { OpenProcessToken(GetCurrentProcess(), access, &mut token) };
    (ok != 0 && !token.is_null()).then(|| HandleGuard(token))
}

/// 检测当前进程访问令牌是否已处于 UAC 管理员提权态（High Integrity）。
pub(crate) fn is_current_process_elevated() -> bool {
    let Some(token) = open_self_token(TOKEN_QUERY) else {
        return false;
    };
    let (mut elev, mut ret_len) = (TOKEN_ELEVATION { TokenIsElevated: 0 }, 0_u32);
    // SAFETY: 传入匹配的 `TOKEN_ELEVATION` 栈结构读取提权标志位。
    let ok = unsafe {
        GetTokenInformation(
            token.0,
            TokenElevation,
            (&raw mut elev).cast(),
            std::mem::size_of::<TOKEN_ELEVATION>() as u32,
            &mut ret_len,
        )
    };
    ok != 0 && elev.TokenIsElevated != 0
}

/// 查询当前进程所属用户 SID 字符串（仅用于非提权开发单测环境构造自访问 DACL）。
pub(crate) fn current_process_user_sid_string() -> Option<String> {
    let token = open_self_token(TOKEN_QUERY)?;
    let mut needed = 0_u32;
    // SAFETY: 首次传空缓冲区探测 `TokenUser` 所需字节数。
    unsafe {
        GetTokenInformation(token.0, TokenUser, ptr::null_mut(), 0, &mut needed);
    }
    if needed == 0 || needed > 4096 {
        return None;
    }
    let mut buf = vec![0_usize; (needed as usize).div_ceil(std::mem::size_of::<usize>())];
    // SAFETY: `buf` 以 `usize` 元素分配，天然满足 `TOKEN_USER` 指针级对齐且总容量 >= `needed` 字节。
    #[rustfmt::skip]
    let ok = unsafe { GetTokenInformation(token.0, TokenUser, buf.as_mut_ptr().cast(), needed, &mut needed) };
    if ok == 0 {
        return None;
    }
    // SAFETY: `GetTokenInformation` 成功后对齐缓冲区起始位置即为有效 `TOKEN_USER`。
    let user_sid = unsafe { (*buf.as_ptr().cast::<TOKEN_USER>()).User.Sid };
    if user_sid.is_null() {
        return None;
    }
    let mut wide_sid: *mut u16 = ptr::null_mut();
    // SAFETY: `user_sid` 在 `buf` 存活期内有效，成功后返回的宽字符串由 `LocalFree` 释放。
    if unsafe { ConvertSidToStringSidW(user_sid, &mut wide_sid) } == 0 || wide_sid.is_null() {
        return None;
    }
    let _sid_guard = LocalMemGuard(wide_sid.cast());
    // SAFETY: `ConvertSidToStringSidW` 返回以 NUL 结尾的 UTF-16 字符串。
    let text = unsafe {
        let mut len = 0_usize;
        while *wide_sid.add(len) != 0 {
            len += 1;
        }
        String::from_utf16_lossy(std::slice::from_raw_parts(wide_sid, len))
    };
    Some(text)
}

/// 已解析的受保护安全描述符视图（内部指针由 `_guard` 托管生命周期，目录递归期间单次解析复用）。
pub(super) struct ParsedProtectedSd {
    /// 托管底层自相对 `SECURITY_DESCRIPTOR` 内存块。
    pub(super) _guard: LocalMemGuard,
    /// `SetSecurityInfo` 需写入的 `SECURITY_INFORMATION` 位掩码。
    pub(super) flags: u32,
    /// 提权态管理员组（`O:BA`）Owner SID 指针。
    pub(super) owner: PSID,
    /// 禁用继承的受保护 DACL 指针。
    pub(super) dacl: *mut ACL,
    /// 提权态高完整性强制标签（`High MIC`）SACL 指针。
    pub(super) sacl: *mut ACL,
}

/// 将受保护目录 SDDL 单次解析为 `Owner + High MIC SACL + Protected DACL` 指针结构。
pub(super) fn parse_protected_sddl(
    sddl: &str,
    elevated: bool,
) -> Result<ParsedProtectedSd, String> {
    let wide: Vec<u16> = OsStr::new(sddl).encode_wide().chain(Some(0)).collect();
    let mut sd: PSECURITY_DESCRIPTOR = ptr::null_mut();
    // SAFETY: `wide` 为 NUL 结尾有效 SDDL 宽串，成功返回的 `sd` 交由 `LocalMemGuard` 释放。
    #[rustfmt::skip]
    let ok = unsafe { ConvertStringSecurityDescriptorToSecurityDescriptorW(wide.as_ptr(), SDDL_REVISION_1, &mut sd, ptr::null_mut()) };
    if ok == 0 || sd.is_null() {
        return Err(format!(
            "解析安全描述符失败：{}",
            std::io::Error::last_os_error()
        ));
    }
    let guard = LocalMemGuard(sd);
    let (mut d_ok, mut d_def, mut dacl) = (0_i32, 0_i32, ptr::null_mut());
    // SAFETY: 从有效 `sd` 提取内部 DACL 指针（生命周期受 `guard` 保护）。
    if unsafe { GetSecurityDescriptorDacl(sd, &mut d_ok, &mut dacl, &mut d_def) } == 0
        || d_ok == 0
        || dacl.is_null()
    {
        return Err("受保护目录安全描述符缺少有效 DACL。".into());
    }
    let (mut owner, mut sacl) = (ptr::null_mut(), ptr::null_mut());
    let mut flags = DACL_SECURITY_INFORMATION | PROTECTED_DACL_SECURITY_INFORMATION;
    if elevated {
        let (mut o_def, mut s_ok, mut s_def) = (0_i32, 0_i32, 0_i32);
        // SAFETY: 从同一有效 `sd` 提取 `O:BA` Owner SID 与 `S:(ML;OICI;NW;;;HI)` SACL。
        let valid = unsafe {
            GetSecurityDescriptorOwner(sd, &mut owner, &mut o_def) != 0
                && !owner.is_null()
                && GetSecurityDescriptorSacl(sd, &mut s_ok, &mut sacl, &mut s_def) != 0
                && s_ok != 0
                && !sacl.is_null()
        };
        if !valid {
            return Err("受保护目录安全描述符缺少有效管理员 Owner 或高完整性 SACL。".into());
        }
        flags |= OWNER_SECURITY_INFORMATION | LABEL_SECURITY_INFORMATION;
    }
    Ok(ParsedProtectedSd {
        _guard: guard,
        flags,
        owner,
        dacl,
        sacl,
    })
}
