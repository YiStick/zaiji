// 排列与拖动前恢复最小化/最大化窗口，并在跨屏移窗时等待目标显示器 DPI 与 DWM 外框稳定。
use crate::{
    multi_layout_math::valid_size,
    multi_window_bounds::{WindowBounds, bounds},
};
use std::time::{Duration, Instant};
use windows_sys::Win32::{
    Foundation::{HWND, RECT},
    UI::WindowsAndMessaging::{
        IsIconic, IsZoomed, SW_RESTORE, SWP_NOACTIVATE, SWP_NOSIZE, SWP_NOZORDER, SetWindowPos,
        ShowWindow,
    },
};

// 恢复常规窗口态与等待跨屏 DPI 稳定的最长时间、轮询间隔及还原稳定窗口。
const RESTORE_TIMEOUT: Duration = Duration::from_millis(800);
const RESTORE_SETTLE: Duration = Duration::from_millis(48);
const POLL_INTERVAL: Duration = Duration::from_millis(16);

/// 将单次物理边界压平为可比较数组，供还原与跨屏 DPI 稳定采样共用。
fn bounds_key(current: &WindowBounds) -> [i32; 12] {
    [
        current.outer.left,
        current.outer.top,
        current.outer.right,
        current.outer.bottom,
        current.visible.left,
        current.visible.top,
        current.visible.right,
        current.visible.bottom,
        current.client.left,
        current.client.top,
        current.client.right,
        current.client.bottom,
    ]
}

/// goal 为目标可见左上角，measured 为同 DPI 实测边界；返回应提交给 SetWindowPos 的外框左上角。
pub(crate) fn outer_for_visible(
    goal: (i32, i32),
    measured: &WindowBounds,
) -> Result<(i32, i32), String> {
    // offset_x / offset_y 是当前 DPI 下不可见阴影外框相对可见边界的偏移。
    let offset_x = measured
        .outer
        .left
        .checked_sub(measured.visible.left)
        .ok_or("外框横坐标偏移溢出。")?;
    let offset_y = measured
        .outer
        .top
        .checked_sub(measured.visible.top)
        .ok_or("外框纵坐标偏移溢出。")?;
    Ok((
        goal.0.checked_add(offset_x).ok_or("外框横坐标溢出。")?,
        goal.1.checked_add(offset_y).ok_or("外框纵坐标溢出。")?,
    ))
}

/// measured 为当前 DPI 实测边界；返回不可见外框相对可见边界的偏移，用于检测跨 DPI 边框变化。
pub(crate) fn frame_offset(measured: &WindowBounds) -> (i32, i32) {
    (
        measured.outer.left - measured.visible.left,
        measured.outer.top - measured.visible.top,
    )
}

/// hwnd 为已核实托管主窗；若处于最小化或最大化态则先还原并等待客户区恢复有效。
pub(crate) fn restore_normal(hwnd: HWND) -> Result<(), String> {
    // SAFETY: hwnd 已由调用者核实归属，仅查询最小化与最大化状态。
    if unsafe { IsIconic(hwnd) == 0 && IsZoomed(hwnd) == 0 } {
        return Ok(());
    }
    let _suppress = crate::multi_window_maximize::suppress_restore(hwnd);
    // SAFETY: 还原托管主窗至常规态，避免最小化零尺寸或最大化态阻断排列。
    unsafe { ShowWindow(hwnd, SW_RESTORE) };
    let deadline = Instant::now() + RESTORE_TIMEOUT;
    let mut stable: Option<([i32; 12], Instant)> = None;
    loop {
        // SAFETY: hwnd 在本轮互斥操作锁下有效。
        let normal = unsafe { IsIconic(hwnd) == 0 && IsZoomed(hwnd) == 0 };
        if normal
            && let Ok(actual) = bounds(hwnd)
            && actual.client_size().0 > 0
            && actual.client_size().1 > 0
        {
            let sample = bounds_key(&actual);
            if stable
                .is_some_and(|(prev, since)| prev == sample && since.elapsed() >= RESTORE_SETTLE)
            {
                return Ok(());
            }
            if stable.is_none_or(|(prev, _)| prev != sample) {
                stable = Some((sample, Instant::now()));
            }
        } else {
            stable = None;
        }
        if Instant::now() >= deadline {
            return Err("无法还原最小化或最大化窗口，请手动还原后重试。".into());
        }
        std::thread::sleep(POLL_INTERVAL);
    }
}

/// 跨屏移动前将窗口先送达目标显示器并等待 WM_DPICHANGED 与 DWM 外框收敛，必要时恢复原客户区。
/// hwnd 已持有操作锁，work 与 monitor_id 为目标显示器工作区和稳定设备名。
pub(crate) fn prepare_on_monitor(hwnd: HWND, work: RECT, monitor_id: &str) -> Result<(), String> {
    restore_normal(hwnd)?;
    if crate::multi_monitors::id_for_window(hwnd)? == monitor_id {
        return Ok(());
    }
    // target_client 记录跨屏前真实客户区；不同 DPI 屏幕切换后保持设定画面尺寸不变。
    let before = bounds(hwnd)?;
    let (client_w, client_h) = before.client_size();
    // SAFETY: hwnd 已核实归属，仅同步投递初始跨屏坐标以触发目标屏 DPI 切换。
    if unsafe {
        SetWindowPos(
            hwnd,
            std::ptr::null_mut(),
            work.left,
            work.top,
            0,
            0,
            SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE,
        )
    } == 0
    {
        return Err(format!(
            "跨显示器移动窗口失败：{}",
            std::io::Error::last_os_error()
        ));
    }
    // 等待窗口进入目标显示器且连续两次边界采样完全一致，确认 DPI 与标题栏缩放完成。
    let deadline = Instant::now() + RESTORE_TIMEOUT;
    let mut previous: Option<[i32; 12]> = None;
    loop {
        let on_target = crate::multi_monitors::id_for_window(hwnd)? == monitor_id;
        let sample = bounds_key(&bounds(hwnd)?);
        if on_target && previous == Some(sample) {
            break;
        }
        previous = on_target.then_some(sample);
        if Instant::now() >= deadline {
            break;
        }
        std::thread::sleep(POLL_INTERVAL);
    }
    let settled = bounds(hwnd)?;
    if settled.client_size() != (client_w, client_h) && valid_size(client_w, client_h) {
        crate::multi_window_resize::exact(hwnd, client_w, client_h, false, Default::default())?;
    }
    Ok(())
}

#[cfg(test)]
#[path = "multi_layout_prepare_tests.rs"]
mod tests;
