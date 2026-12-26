//! Windows 进程提权态（`TokenElevation`）检测、当前用户 SID 读取与受保护 SDDL 生成。

use std::ptr;
use windows_sys::Win32::{
    Foundation::{CloseHandle, HANDLE, HLOCAL, LocalFree},
    Security::{
        Authorization::ConvertSidToStringSidW, GetTokenInformation, TOKEN_ELEVATION, TOKEN_QUERY,
        TOKEN_USER, TokenElevation, TokenUser,
    },
    System::Threading::{GetCurrentProcess, OpenProcessToken},
};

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

struct HandleGuard(HANDLE);

impl Drop for HandleGuard {
    fn drop(&mut self) {
        if !self.0.is_null() {
            // SAFETY: `self.0` 由 `OpenProcessToken` 成功打开，离开作用域时独占关闭一次。
            unsafe {
                CloseHandle(self.0);
            }
        }
    }
}

/// 检测当前进程访问令牌是否已处于 UAC 管理员提权态（High Integrity）。
pub(crate) fn is_current_process_elevated() -> bool {
    let mut token: HANDLE = ptr::null_mut();
    // SAFETY: 查询当前进程自身只读令牌句柄。
    if unsafe { OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &mut token) } == 0
        || token.is_null()
    {
        return false;
    }
    let _guard = HandleGuard(token);
    let mut elevation = TOKEN_ELEVATION { TokenIsElevated: 0 };
    let mut ret_len = 0_u32;
    // SAFETY: 传入匹配的 `TOKEN_ELEVATION` 栈结构读取提权标志位。
    let ok = unsafe {
        GetTokenInformation(
            token,
            TokenElevation,
            (&mut elevation as *mut TOKEN_ELEVATION).cast(),
            std::mem::size_of::<TOKEN_ELEVATION>() as u32,
            &mut ret_len,
        )
    };
    ok != 0 && elevation.TokenIsElevated != 0
}

/// 查询当前进程所属用户 SID 字符串（仅用于非提权开发单测环境构造自访问 DACL）。
pub(crate) fn current_process_user_sid_string() -> Option<String> {
    let mut token: HANDLE = ptr::null_mut();
    // SAFETY: 打开当前进程只读访问令牌以查询 `TokenUser`。
    if unsafe { OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &mut token) } == 0
        || token.is_null()
    {
        return None;
    }
    let _guard = HandleGuard(token);
    let mut needed = 0_u32;
    // SAFETY: 首次传空缓冲区探测 `TokenUser` 所需字节数。
    unsafe {
        GetTokenInformation(token, TokenUser, ptr::null_mut(), 0, &mut needed);
    }
    if needed == 0 || needed > 4096 {
        return None;
    }
    let mut buf = vec![0_u8; needed as usize];
    // SAFETY: `buf` 按探测字节分配并满足对齐，`TokenUser` 写入结构体及尾随 SID。
    let ok = unsafe {
        GetTokenInformation(
            token,
            TokenUser,
            buf.as_mut_ptr().cast(),
            needed,
            &mut needed,
        )
    };
    if ok == 0 {
        return None;
    }
    // SAFETY: `GetTokenInformation` 成功后缓冲区起始位置即为有效 `TOKEN_USER`。
    let user_sid = unsafe { (*(buf.as_ptr() as *const TOKEN_USER)).User.Sid };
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

/// 生成受保护（禁用父目录继承）的 NTFS SDDL 字符串：提权态仅允许 SYSTEM 与 Administrators 写入。
pub(crate) fn build_admin_locked_sddl(
    elevated: bool,
    allow_users_read_exec: bool,
    dev_user_sid: Option<&str>,
) -> String {
    if elevated {
        if allow_users_read_exec {
            "D:P(A;OICI;FA;;;SY)(A;OICI;FA;;;BA)(A;OICI;GRGX;;;AU)".into()
        } else {
            "D:P(A;OICI;FA;;;SY)(A;OICI;FA;;;BA)".into()
        }
    } else if let Some(sid) = dev_user_sid.filter(|s| s.starts_with("S-1-")) {
        format!("D:P(A;OICI;FA;;;SY)(A;OICI;FA;;;BA)(A;OICI;FA;;;{sid})")
    } else {
        "D:P(A;OICI;FA;;;SY)(A;OICI;FA;;;BA)(A;OICI;FA;;;AU)".into()
    }
}
