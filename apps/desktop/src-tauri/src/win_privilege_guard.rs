//! 基于线程模拟令牌（`ImpersonateSelf` + `OpenThreadToken` + `RevertToSelf`）的零跨线程/零子进程泄漏特权 RAII 守卫。

use super::token_sid::HandleGuard;
#[cfg(test)]
use super::token_sid::open_self_token;
use std::{cell::Cell, ffi::OsStr, marker::PhantomData, os::windows::ffi::OsStrExt, ptr};
use windows_sys::Win32::{
    Foundation::{ERROR_NOT_ALL_ASSIGNED, GetLastError, HANDLE, LUID},
    Security::{
        AdjustTokenPrivileges, ImpersonateSelf, LUID_AND_ATTRIBUTES, LookupPrivilegeValueW,
        PRIVILEGE_SET, PrivilegeCheck, RevertToSelf, SE_PRIVILEGE_ENABLED, SecurityImpersonation,
        TOKEN_ADJUST_PRIVILEGES, TOKEN_PRIVILEGES, TOKEN_QUERY,
    },
    System::{
        SystemServices::PRIVILEGE_SET_ALL_NECESSARY,
        Threading::{GetCurrentThread, OpenThreadToken},
    },
};

thread_local! {
    static THREAD_GUARD_STATE: Cell<(usize, bool)> = const { Cell::new((0, false)) };
}

fn open_current_thread_token(access: u32) -> Option<HandleGuard> {
    let mut token: HANDLE = ptr::null_mut();
    // SAFETY: `OpenThreadToken(..., 1, ...)` 以进程安全上下文打开当前线程自身的模拟令牌句柄。
    let ok = unsafe { OpenThreadToken(GetCurrentThread(), access, 1, &mut token) };
    (ok != 0 && !token.is_null()).then(|| HandleGuard(token))
}

fn lookup_luid(name: &str) -> Option<LUID> {
    let wide: Vec<u16> = OsStr::new(name).encode_wide().chain(Some(0)).collect();
    let mut luid = LUID {
        LowPart: 0,
        HighPart: 0,
    };
    // SAFETY: `wide` 为 NUL 结尾特权名常量，查询本机对应 LUID。
    (unsafe { LookupPrivilegeValueW(ptr::null(), wide.as_ptr(), &mut luid) } != 0).then_some(luid)
}

fn check_token_privilege(token: HANDLE, name: &str) -> bool {
    let Some(luid) = lookup_luid(name) else {
        return false;
    };
    let mut ps = PRIVILEGE_SET {
        PrivilegeCount: 1,
        Control: PRIVILEGE_SET_ALL_NECESSARY,
        Privilege: [LUID_AND_ATTRIBUTES {
            Luid: luid,
            Attributes: 0,
        }],
    };
    let mut result = 0_i32;
    // SAFETY: `token` 具备 `TOKEN_QUERY`，`ps` 与 `result` 均为当前栈帧有效结构。
    unsafe { PrivilegeCheck(token, &mut ps, &mut result) != 0 && result != 0 }
}

/// 查询当前进程主令牌（不含线程模拟令牌）中指定特权是否启用，用于验证主令牌零污染。
#[cfg(test)]
pub(super) fn is_process_privilege_enabled(name: &str) -> bool {
    open_self_token(TOKEN_QUERY).is_some_and(|t| check_token_privilege(t.0, name))
}

/// 查询当前线程生效令牌（优先线程模拟令牌，回退进程主令牌）中指定特权是否启用。
#[cfg(test)]
pub(super) fn is_effective_privilege_enabled(name: &str) -> bool {
    open_current_thread_token(TOKEN_QUERY)
        .or_else(|| open_self_token(TOKEN_QUERY))
        .is_some_and(|t| check_token_privilege(t.0, name))
}

fn set_thread_privilege(token: HANDLE, name: &str, enable: bool) -> bool {
    let Some(luid) = lookup_luid(name) else {
        return false;
    };
    let attr = if enable { SE_PRIVILEGE_ENABLED } else { 0 };
    let tp = TOKEN_PRIVILEGES {
        PrivilegeCount: 1,
        Privileges: [LUID_AND_ATTRIBUTES {
            Luid: luid,
            Attributes: attr,
        }],
    };
    // SAFETY: `token` 为当前线程独占模拟令牌且具备 `TOKEN_ADJUST_PRIVILEGES`，同时核验 `ERROR_NOT_ALL_ASSIGNED`。
    unsafe {
        AdjustTokenPrivileges(token, 0, &tp, 0, ptr::null_mut(), ptr::null_mut()) != 0
            && GetLastError() != ERROR_NOT_ALL_ASSIGNED
    }
}

/// 绑定当前 OS 线程（`!Send + !Sync`）的线程模拟令牌特权守卫。
pub(super) struct ThreadPrivilegeGuard {
    toggled: Vec<&'static str>,
    _thread_bound: PhantomData<*mut ()>,
}

impl ThreadPrivilegeGuard {
    fn acquire(names: &[&'static str]) -> Self {
        let (depth, mut created_imp) = THREAD_GUARD_STATE.with(Cell::get);
        if depth == 0 && open_current_thread_token(TOKEN_QUERY).is_none() {
            // SAFETY: 仅在当前线程尚未携带模拟令牌时克隆自身进程令牌为 `SecurityImpersonation` 级线程令牌。
            created_imp = unsafe { ImpersonateSelf(SecurityImpersonation) != 0 };
        }
        THREAD_GUARD_STATE.with(|c| c.set((depth + 1, created_imp)));
        let mut toggled = Vec::with_capacity(names.len());
        if let Some(tok) = open_current_thread_token(TOKEN_ADJUST_PRIVILEGES | TOKEN_QUERY) {
            for &name in names {
                if !check_token_privilege(tok.0, name) && set_thread_privilege(tok.0, name, true) {
                    toggled.push(name);
                }
            }
        }
        Self {
            toggled,
            _thread_bound: PhantomData,
        }
    }
}

impl Drop for ThreadPrivilegeGuard {
    fn drop(&mut self) {
        let (depth, created_imp) = THREAD_GUARD_STATE.with(Cell::get);
        let next = depth.saturating_sub(1);
        if next == 0 && created_imp {
            THREAD_GUARD_STATE.with(|c| c.set((0, false)));
            // SAFETY: 最外层守卫在创建它的同一 OS 线程析构，丢弃本线程模拟令牌回到干净的进程主令牌。
            unsafe {
                let _ = RevertToSelf();
            }
        } else {
            if let Some(tok) = open_current_thread_token(TOKEN_ADJUST_PRIVILEGES | TOKEN_QUERY) {
                for name in &self.toggled {
                    let _ = set_thread_privilege(tok.0, name, false);
                }
            }
            THREAD_GUARD_STATE.with(|c| c.set((next, if next == 0 { false } else { created_imp })));
        }
    }
}

/// 仅在当前线程模拟令牌上开启 `SeTakeOwnershipPrivilege` 与 `SeBackupPrivilege`（绝不污染进程主令牌与其他线程）。
pub(super) fn acquire_rescue_privileges() -> ThreadPrivilegeGuard {
    ThreadPrivilegeGuard::acquire(&["SeTakeOwnershipPrivilege", "SeBackupPrivilege"])
}

/// 仅在当前线程模拟令牌上临时开启 `SeRestorePrivilege`，退出闭包立即还原或丢弃模拟令牌。
pub(super) fn with_scoped_restore_privilege<T, F: FnOnce() -> T>(f: F) -> T {
    let _g = ThreadPrivilegeGuard::acquire(&["SeRestorePrivilege"]);
    f()
}
