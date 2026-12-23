// 单窗移动复用批量提交与真实边界确认，消除DWM陈旧样本引起的累计纠偏。
use crate::multi_window_bounds::{WindowBounds, bounds};
use windows_sys::Win32::Foundation::HWND;

/// 调用者已核实原进程与物理DPI上下文，移动后必须精确观察成功。
pub fn place(hwnd: HWND, x: i32, y: i32) -> Result<(), String> {
    crate::multi_window_frame::prepare(hwnd)?;
    place_measured(hwnd, x, y, bounds(hwnd)?)
}

/// measured是本轮测量，不使用前次DWM偏移追加纠正。
pub(crate) fn place_measured(
    hwnd: HWND,
    x: i32,
    y: i32,
    measured: WindowBounds,
) -> Result<(), String> {
    crate::multi_position_batch::place(&[(hwnd, x, y, measured)], true).map(|_| ())
}
