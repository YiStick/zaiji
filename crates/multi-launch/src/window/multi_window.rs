// 为本工具启动或核实恢复的游戏主窗口设置标题，操作前对 HWND 归属与进程三元组做双夹心核验。
use crate::{
    multi_account_process::{self, AccountProcess},
    multi_launch::{LaunchState, instance_status, normalize_id},
};
use windows_sys::Win32::{
    Foundation::HWND,
    UI::WindowsAndMessaging::{
        GetWindowTextLengthW, GetWindowTextW, GetWindowThreadProcessId, PostMessageW,
        SetWindowTextW, WM_CLOSE,
    },
};

#[path = "multi_window_readiness.rs"]
pub mod readiness;

// 按目标进程寻找可见主窗口；未出现时返回空。
pub fn find_main_window(pid: u32) -> Option<HWND> {
    crate::multi_window_search::find(&[pid]).remove(&pid)
}

/// 在拿到窗口句柄后、发起修改前复查 HWND 所属 PID 与目标进程三元组，阻断 PID 复用 TOCTOU。
pub(crate) fn verify_window_belongs_to(
    hwnd: HWND,
    process: &AccountProcess,
) -> Result<bool, String> {
    if hwnd.is_null() {
        return Ok(false);
    }
    let mut owner = 0;
    // SAFETY: hwnd 来自本轮枚举；owner 为栈上有效 PID 输出指针。
    unsafe { GetWindowThreadProcessId(hwnd, &mut owner) };
    if owner != process.pid {
        return Ok(false);
    }
    multi_account_process::is_running(process)
}

/// 查找实例主窗口并同步完成双夹心三元组归属核验。
pub(crate) fn verified_main_window(
    id: &str,
    state: &LaunchState,
) -> Result<Option<(HWND, AccountProcess)>, String> {
    let norm = normalize_id(id)?;
    let Some((process, _)) = state.identity(&norm)? else {
        return Ok(None);
    };
    if !multi_account_process::is_running(&process)? {
        return Ok(None);
    }
    let Some(hwnd) = find_main_window(process.pid) else {
        return Ok(None);
    };
    if !verify_window_belongs_to(hwnd, &process)? {
        return Ok(None);
    }
    Ok(Some((hwnd, process)))
}

// 返回是否找到窗口；找不到时由前端等待后再次尝试。
pub fn set_instance_title(id: String, title: String, state: &LaunchState) -> Result<bool, String> {
    let text = title.trim();
    if text.is_empty() || text.chars().count() > 100 || text.contains('\0') {
        return Err("窗口标题无效。".into());
    }
    let Some((hwnd, process)) = verified_main_window(&id, state)? else {
        return Ok(false);
    };
    let title: Vec<u16> = text.encode_utf16().chain(Some(0)).collect();
    let mut existing = vec![0_u16; title.len()];
    let length = title.len() as i32 - 1;
    // SAFETY: hwnd 已核实归属当前存活游戏进程，缓冲区按实际长度分配。
    let same = unsafe {
        GetWindowTextLengthW(hwnd) == length
            && GetWindowTextW(hwnd, existing.as_mut_ptr(), title.len() as i32) == length
    } && existing == title;
    if same {
        crate::multi_window_caption::track(hwnd);
        return Ok(true);
    }
    if !verify_window_belongs_to(hwnd, &process)? {
        return Ok(false);
    }
    // SAFETY: 双夹心核验确认 hwnd 仍属目标游戏进程，title 以 NUL 结尾。
    let changed = unsafe { SetWindowTextW(hwnd, title.as_ptr()) } != 0;
    crate::multi_window_frame::prepare(hwnd)?;
    if changed {
        crate::multi_window_caption::refresh(hwnd);
    }
    Ok(changed)
}

// 查询窗口是否出现，不代表登录成功。
pub fn instance_window_ready(id: String, state: &LaunchState) -> Result<bool, String> {
    let status = instance_status(id, state)?;
    Ok(status.pid.and_then(find_main_window).is_some())
}

// 向已核实关联的窗口发送正常关闭请求，兼容重启后恢复的窗口。
pub fn close_instance(id: String, state: &LaunchState) -> Result<(), String> {
    let norm = normalize_id(&id)?;
    let (process, _) = state.identity(&norm)?.ok_or("窗口进程已退出。")?;
    request_close(&process)
}

/// process 为已登记的原进程；在发送关闭消息之前复查窗口归属和系统身份。
pub(crate) fn request_close(process: &AccountProcess) -> Result<(), String> {
    if !multi_account_process::is_running(process)? {
        return Err("窗口进程已退出。".into());
    }
    let hwnd = find_main_window(process.pid).ok_or("未找到窗口，请稍后重试或在游戏中关闭。")?;
    if !verify_window_belongs_to(hwnd, process)? {
        return Err("待关闭窗口的进程身份已变化。".into());
    }
    // SAFETY: 已核对本轮窗口的原进程归属；关闭消息没有指针参数。
    if unsafe { PostMessageW(hwnd, WM_CLOSE, 0, 0) } == 0 {
        return Err("无法发送关闭请求。".into());
    }
    Ok(())
}
