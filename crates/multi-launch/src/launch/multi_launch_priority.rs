//! 进程身份核验的调度优先级自动恢复模块。
//!
//! 配合启动期 `LaunchPriority::BelowNormal` 削峰策略使用：当单窗完成初始化确认或批量启动批次结束时，
//! 在同一 Win32 进程句柄上先严格核验 `PID + 创建时间 + 可执行文件路径`，仅在确认身份一致且当前
//! 仍为 `BELOW_NORMAL_PRIORITY_CLASS` 时幂等恢复为 `NORMAL_PRIORITY_CLASS`，绝不修改任何外部或用户自定义优先级进程。
use crate::{
    multi_account_process::AccountProcess,
    multi_launch_state::LaunchState,
    multi_process_identity::{IdentityError, inspect_handle},
};
use std::collections::HashSet;
use windows_sys::Win32::{
    Foundation::{CloseHandle, ERROR_INVALID_PARAMETER, HANDLE},
    System::Threading::{
        BELOW_NORMAL_PRIORITY_CLASS, GetPriorityClass, NORMAL_PRIORITY_CLASS, OpenProcess,
        PROCESS_QUERY_LIMITED_INFORMATION, PROCESS_SET_INFORMATION, SetPriorityClass,
    },
};

/// Win32 进程句柄 RAII 守卫，确保无论提前返回或异常展开均调用 `CloseHandle` 释放句柄。
struct ProcessHandleGuard(HANDLE);

impl Drop for ProcessHandleGuard {
    fn drop(&mut self) {
        if !self.0.is_null() {
            // SAFETY：本守卫独占 `OpenProcess` 返回的有效内核句柄，析构时仅关闭一次。
            unsafe {
                CloseHandle(self.0);
            }
        }
    }
}

/// 在核验进程身份后将处于 `BelowNormal` 的托管进程幂等恢复为 `Normal` 调度优先级。
///
/// - `identity`：已登记的托管进程身份（含 `pid`、`created`、`image`）。
/// - 返回 `Ok(true)` 表示目标进程确实被本次调用从 `BELOW_NORMAL_PRIORITY_CLASS` 恢复为 `NORMAL_PRIORITY_CLASS`；
/// - 返回 `Ok(false)` 表示进程已退出、PID 已被复用（身份不匹配），或当前并非 `BELOW_NORMAL_PRIORITY_CLASS`；
/// - 仅在访问权限或底层 Win32 查询/写入失败时返回 `Err`，调用方应视为非阻断诊断。
pub fn restore_normal_priority(identity: &AccountProcess) -> Result<bool, String> {
    if identity.pid == 0 {
        return Ok(false);
    }
    // SAFETY：向系统申请最小必要权限（查询身份 + 修改调度优先级）打开指定 PID。
    let handle = unsafe {
        OpenProcess(
            PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_SET_INFORMATION,
            0,
            identity.pid,
        )
    };
    if handle.is_null() {
        let error = std::io::Error::last_os_error();
        return if error.raw_os_error() == Some(ERROR_INVALID_PARAMETER as i32) {
            Ok(false)
        } else {
            Err(format!("无法打开进程以恢复正常调度优先级：{error}"))
        };
    }
    let _guard = ProcessHandleGuard(handle);
    // SAFETY：在同一已打开句柄上读取创建时间与镜像路径，防止检查与修改之间发生 PID 复用。
    let Some(live) = (unsafe { inspect_handle(handle) }).map_err(|error| match error {
        IdentityError::Times(err) => format!("无法核实待恢复进程的创建时间：{err}"),
        IdentityError::Image(err) => format!("无法核实待恢复进程的路径：{err}"),
    })?
    else {
        return Ok(false);
    };
    if !live.matches(identity.created, &identity.image) {
        return Ok(false);
    }
    // SAFETY：`handle` 持有 `PROCESS_QUERY_LIMITED_INFORMATION`，查询当前进程优先级类。
    let current = unsafe { GetPriorityClass(handle) };
    if current == 0 {
        return Err(format!(
            "无法读取进程当前调度优先级：{}",
            std::io::Error::last_os_error()
        ));
    }
    if current != BELOW_NORMAL_PRIORITY_CLASS {
        return Ok(false);
    }
    // SAFETY：`handle` 持有 `PROCESS_SET_INFORMATION` 且已核验身份并确认当前为 BelowNormal。
    if unsafe { SetPriorityClass(handle, NORMAL_PRIORITY_CLASS) } == 0 {
        return Err(format!(
            "恢复进程正常调度优先级失败：{}",
            std::io::Error::last_os_error()
        ));
    }
    Ok(true)
}

/// 对指定实例标识列表中的托管进程批量执行非阻断优先级恢复。
///
/// 在短锁内仅复制匹配进程的身份快照，所有 Win32 系统调用均在锁外执行；单窗恢复失败仅记录诊断日志。
pub fn restore_batch_priorities(state: &LaunchState, ids: &[String]) {
    if ids.is_empty() {
        return;
    }
    let unique: HashSet<&str> = ids.iter().map(String::as_str).collect();
    let identities: Vec<AccountProcess> = {
        let Ok(processes) = state.0.lock() else {
            return;
        };
        unique
            .into_iter()
            .filter_map(|id| processes.get(id).map(|process| process.identity.clone()))
            .collect()
    };
    restore_identities(identities);
}

/// 兜底扫描并恢复 `LaunchState` 中全部仍在运行的托管进程正常优先级。
///
/// 因 `restore_normal_priority` 仅在当前确实为 `BELOW_NORMAL_PRIORITY_CLASS` 时才写入，
/// 本函数极速且完全幂等，用于批次结束或异常释放时防止任何托管窗口滞留在低优先级。
pub fn restore_all_managed_priorities(state: &LaunchState) {
    let identities: Vec<AccountProcess> = {
        let Ok(processes) = state.0.lock() else {
            return;
        };
        processes
            .values()
            .map(|process| process.identity.clone())
            .collect()
    };
    restore_identities(identities);
}

/// 逐一执行非阻断优先级恢复，避免单个窗口访问异常中断同批其余窗口恢复。
fn restore_identities(identities: Vec<AccountProcess>) {
    for identity in identities {
        if let Err(error) = restore_normal_priority(&identity) {
            crate::logging::warn(
                "multi",
                &format!(
                    "恢复窗口 {} 正常调度优先级失败：{error}",
                    identity.window_id
                ),
            );
        }
    }
}

#[cfg(test)]
#[path = "multi_launch_priority_tests.rs"]
mod tests;
