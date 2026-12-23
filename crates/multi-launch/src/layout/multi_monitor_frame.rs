// 按目标显示器真实 DPI 估算标准带标题栏窗口的可见外框增量，使启动前预览与启动后实测一致。
use crate::multi_layout_engine::WindowFrameHint;
use windows_sys::Win32::{
    Foundation::RECT,
    Graphics::Gdi::HMONITOR,
    UI::{
        HiDpi::{AdjustWindowRectExForDpi, GetDpiForMonitor, MDT_EFFECTIVE_DPI},
        WindowsAndMessaging::WS_OVERLAPPEDWINDOW,
    },
};

// 标准 100% 缩放基线 DPI 与安全上下界，避免异常驱动返回值导致估算溢出。
const BASE_DPI: u32 = 96;
const MAX_DPI: u32 = 480;
// 100% 缩放下标准标题栏加顶边框回退值（SM_CYCAPTION 23 + SM_CYFRAME 4 + SM_CXPADDEDBORDER 4）。
const FALLBACK_TOP_AT_96_DPI: i32 = 31;
// 与前端及排列引擎保持一致的可共享单边细边框物理像素上限。
const MAX_SHARED_BORDER: i32 = 16;

/// 读取指定物理显示器的有效 DPI；系统接口不可用时安全回退至 96 DPI。
/// HMONITOR 为 Win32 不透明系统句柄，不作为 Rust 裸指针解引用。
#[allow(clippy::not_unsafe_ptr_arg_deref)]
pub fn dpi_for_monitor(monitor: HMONITOR) -> u32 {
    if monitor.is_null() {
        return BASE_DPI;
    }
    // dpi_x/dpi_y 接收操作系统返回的水平与垂直有效 DPI。
    let mut dpi_x = BASE_DPI;
    let mut dpi_y = BASE_DPI;
    // SAFETY: monitor 来自系统枚举回调，dpi_x/dpi_y 指针在同步调用期间有效。
    let hr = unsafe { GetDpiForMonitor(monitor, MDT_EFFECTIVE_DPI, &mut dpi_x, &mut dpi_y) };
    if hr >= 0 && dpi_x > 0 {
        dpi_x.clamp(BASE_DPI, MAX_DPI)
    } else {
        BASE_DPI
    }
}

/// 按给定 DPI 计算标准带标题栏窗口（WS_OVERLAPPEDWINDOW）的 DWM 可见边框与标题栏高度。
pub fn estimate_for_dpi(dpi: u32) -> WindowFrameHint {
    let clamped_dpi = dpi.clamp(BASE_DPI, MAX_DPI);
    // visible_border 对应 DWM 1 DIP 可见细边框在当前 DPI 下的四舍五入物理像素厚度。
    let visible_border =
        ((clamped_dpi + BASE_DPI / 2) / BASE_DPI).clamp(1, MAX_SHARED_BORDER as u32) as i32;
    let mut rect = RECT {
        left: 0,
        top: 0,
        right: 1280,
        bottom: 720,
    };
    // SAFETY: rect 为栈上有效结构体，仅按目标 DPI 换算标准窗口非客户区高度。
    let adjusted =
        unsafe { AdjustWindowRectExForDpi(&mut rect, WS_OVERLAPPEDWINDOW, 0, 0, clamped_dpi) };
    // Windows 10/11 下 DWM 顶部无不可见阴影边距，client.top - visible.top 即 -rect.top。
    let top_inset = if adjusted != 0 && rect.top < 0 {
        (-rect.top).max(visible_border)
    } else {
        ((FALLBACK_TOP_AT_96_DPI * clamped_dpi as i32 + (BASE_DPI as i32) / 2) / BASE_DPI as i32)
            .max(visible_border)
    };
    WindowFrameHint {
        extra_width: visible_border * 2,
        extra_height: top_inset + visible_border,
        border_left: visible_border,
        border_right: visible_border,
        border_top: visible_border,
        border_bottom: visible_border,
    }
}

/// 一次返回目标显示器的真实有效 DPI 及对应的预启动窗口装饰估算。
pub fn estimate_for_monitor(monitor: HMONITOR) -> (u32, WindowFrameHint) {
    let dpi = dpi_for_monitor(monitor);
    (dpi, estimate_for_dpi(dpi))
}

#[cfg(test)]
#[path = "multi_monitor_frame_tests.rs"]
mod tests;
