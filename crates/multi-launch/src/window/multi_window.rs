// 为本工具启动或核实恢复的游戏主窗口设置标题，其他工具的窗口不接管。
use crate::{
    multi_account_process::{self, AccountProcess},
    multi_launch::{LaunchState, instance_status, validate_id},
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

// 返回是否找到窗口；找不到时由前端等待后再次尝试。
pub fn set_instance_title(id: String, title: String, state: &LaunchState) -> Result<bool, String> {
    let text = title.trim();
    if text.is_empty() || text.chars().count() > 100 || text.contains('\0') {
        return Err("窗口标题无效。".into());
    }
    let status = instance_status(id, state)?;
    let Some(pid) = status.pid else {
        return Ok(false);
    };
    let Some(hwnd) = find_main_window(pid) else {
        return Ok(false);
    };
    let title: Vec<u16> = text.encode_utf16().chain(Some(0)).collect();
    // existing 与 length 用于跳过重复标题消息，避免每轮状态查询触发游戏重绘标题栏。
    let mut existing = vec![0_u16; title.len()];
    let length = title.len() as i32 - 1;
    let same = unsafe {
        GetWindowTextLengthW(hwnd) == length
            && GetWindowTextW(hwnd, existing.as_mut_ptr(), title.len() as i32) == length
    } && existing == title;
    // changed 表示标题已正确应用；标题未变时只补登记事件跟踪，跳过冗余边框与标题写入。
    if same {
        crate::multi_window_caption::track(hwnd);
        return Ok(true);
    }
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
    validate_id(&id)?;
    let (process, _) = state.identity(&id)?.ok_or("窗口进程已退出。")?;
    request_close(&process)
}

/// process 为已登记的原进程；在发送关闭消息之前复查窗口归属和系统身份。
pub(crate) fn request_close(process: &AccountProcess) -> Result<(), String> {
    if !multi_account_process::is_running(process)? {
        return Err("窗口进程已退出。".into());
    }
    let hwnd = find_main_window(process.pid).ok_or("未找到窗口，请稍后重试或在游戏中关闭。")?;
    let mut owner = 0;
    // SAFETY: hwnd 来自本轮窗口枚举；owner 是当前调用期间有效的 PID 输出地址。
    unsafe { GetWindowThreadProcessId(hwnd, &mut owner) };
    if owner != process.pid || !multi_account_process::is_running(process)? {
        return Err("待关闭窗口的进程身份已变化。".into());
    }
    // SAFETY: 已核对本轮窗口的原进程归属；关闭消息没有指针参数。
    if unsafe { PostMessageW(hwnd, WM_CLOSE, 0, 0) } == 0 {
        return Err("无法发送关闭请求。".into());
    }
    Ok(())
}
