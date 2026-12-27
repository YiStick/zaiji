// 读取每个物理显示器的工作区，坐标使用虚拟桌面的物理像素。
use crate::multi_layout::DpiScope;
use serde::Serialize;
use windows_sys::Win32::{
    Foundation::{LPARAM, RECT},
    Graphics::Gdi::{
        EnumDisplayMonitors, GetMonitorInfoW, HDC, HMONITOR, MONITOR_DEFAULTTONEAREST, MONITORINFO,
        MONITORINFOEXW, MonitorFromWindow,
    },
};

#[derive(Clone, Serialize)]
pub struct LayoutMonitor {
    pub id: String,
    pub primary: bool,
    pub screen_left: i32,
    pub screen_top: i32,
    pub screen_width: i32,
    pub screen_height: i32,
    pub left: i32,
    pub top: i32,
    pub width: i32,
    pub height: i32,
    // 该显示器当前有效 DPI 及按真实 DPI 估算的窗口标题栏与细边框增量。
    pub dpi: u32,
    pub estimated_frame: crate::multi_layout_engine::WindowFrameHint,
}

// 读取当前窗口所在显示器的稳定设备名，供重启后的实际布局同步。
// HWND 为 Win32 不透明系统句柄，不作为 Rust 裸指针解引用。
#[allow(clippy::not_unsafe_ptr_arg_deref)]
pub fn id_for_window(hwnd: windows_sys::Win32::Foundation::HWND) -> Result<String, String> {
    let monitor = unsafe { MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST) };
    let mut info = MONITORINFOEXW::default();
    info.monitorInfo.cbSize = std::mem::size_of::<MONITORINFOEXW>() as u32;
    if monitor.is_null()
        || unsafe {
            GetMonitorInfoW(
                monitor,
                (&mut info as *mut MONITORINFOEXW).cast::<MONITORINFO>(),
            )
        } == 0
    {
        return Err("无法读取游戏窗口所在显示器。".into());
    }
    let end = info
        .szDevice
        .iter()
        .position(|&value| value == 0)
        .unwrap_or(info.szDevice.len());
    Ok(String::from_utf16_lossy(&info.szDevice[..end]))
}

// 调整尺寸时根据窗口所在屏幕限制可见边界，避免覆盖任务栏。
// HWND 为 Win32 不透明系统句柄，不作为 Rust 裸指针解引用。
#[allow(clippy::not_unsafe_ptr_arg_deref)]
pub fn work_for_window(hwnd: windows_sys::Win32::Foundation::HWND) -> Result<RECT, String> {
    let monitor = unsafe { MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST) };
    if monitor.is_null() {
        return Err("无法确定游戏窗口所在显示器。".into());
    }
    let mut info = MONITORINFO {
        cbSize: std::mem::size_of::<MONITORINFO>() as u32,
        ..Default::default()
    };
    if unsafe { GetMonitorInfoW(monitor, &mut info) } == 0 {
        return Err("无法读取显示器工作区。".into());
    }
    Ok(info.rcWork)
}

// 回调只收集操作系统返回的显示器；catch_unwind 阻断任何跨 extern "system" 边界展开。
// SAFETY: 签名匹配 MONITORENUMPROC；data 由同栈帧同步执行的 EnumDisplayMonitors 传入有效 Vec<LayoutMonitor> 指针。
unsafe extern "system" fn collect(monitor: HMONITOR, _: HDC, _: *mut RECT, data: LPARAM) -> i32 {
    std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
        // SAFETY: data 在本次同步枚举栈帧内独占指向可变 Vec<LayoutMonitor>。
        let monitors = unsafe { &mut *(data as *mut Vec<LayoutMonitor>) };
        let mut info = MONITORINFOEXW::default();
        info.monitorInfo.cbSize = std::mem::size_of::<MONITORINFOEXW>() as u32;
        if unsafe {
            GetMonitorInfoW(
                monitor,
                (&mut info as *mut MONITORINFOEXW).cast::<MONITORINFO>(),
            )
        } == 0
        {
            return 1;
        }
        let end = info
            .szDevice
            .iter()
            .position(|&v| v == 0)
            .unwrap_or(info.szDevice.len());
        let work = info.monitorInfo.rcWork;
        let screen = info.monitorInfo.rcMonitor;
        let (dpi, estimated_frame) = crate::multi_monitor_frame::estimate_for_monitor(monitor);
        monitors.push(LayoutMonitor {
            id: String::from_utf16_lossy(&info.szDevice[..end]),
            primary: info.monitorInfo.dwFlags & 1 != 0,
            screen_left: screen.left,
            screen_top: screen.top,
            screen_width: screen.right - screen.left,
            screen_height: screen.bottom - screen.top,
            left: work.left,
            top: work.top,
            width: work.right - work.left,
            height: work.bottom - work.top,
            dpi,
            estimated_frame,
        });
        1
    }))
    .unwrap_or(1)
}

pub fn list_layout_monitors() -> Result<Vec<LayoutMonitor>, String> {
    let _dpi = DpiScope::new()?;
    let mut monitors: Vec<LayoutMonitor> = Vec::new();
    if unsafe {
        EnumDisplayMonitors(
            std::ptr::null_mut(),
            std::ptr::null(),
            Some(collect),
            &mut monitors as *mut _ as LPARAM,
        )
    } == 0
        || monitors.is_empty()
    {
        return Err("无法读取显示器，请检查显示设置后刷新。".into());
    }
    monitors.sort_by_key(|monitor| !monitor.primary);
    Ok(monitors)
}

// 拒绝已经断开的显示器，避免把窗口移到不可见位置。
pub fn work_area(id: &str) -> Result<RECT, String> {
    let monitor = list_layout_monitors()?
        .into_iter()
        .find(|item| item.id == id)
        .ok_or("目标显示器已断开，请刷新屏幕后重新选择。")?;
    Ok(RECT {
        left: monitor.left,
        top: monitor.top,
        right: monitor.left + monitor.width,
        bottom: monitor.top + monitor.height,
    })
}

/// 按显示器稳定设备名读取基于真实 DPI 估算的标准窗口装饰，未找到该屏时返回 None。
pub(crate) fn estimated_frame(
    id: &str,
) -> Result<Option<crate::multi_layout_engine::WindowFrameHint>, String> {
    Ok(list_layout_monitors()?
        .into_iter()
        .find(|item| item.id == id)
        .map(|item| item.estimated_frame))
}
