// 获取游戏窗口的可见边界，排除 Windows 不可见的外框和阴影。
use crate::{
    multi_launch::{LaunchState, instance_status},
    multi_layout::DpiScope,
};
use serde::Serialize;
use windows_sys::Win32::{
    Foundation::{GetLastError, HWND, RECT, SetLastError},
    Graphics::{
        Dwm::{
            DWMWA_EXTENDED_FRAME_BOUNDS, DWMWA_VISIBLE_FRAME_BORDER_THICKNESS,
            DwmGetWindowAttribute,
        },
        Gdi::MapWindowPoints,
    },
    UI::WindowsAndMessaging::{GetClientRect, GetWindowRect, IsIconic, IsZoomed},
};

#[derive(Clone, Copy)]
pub struct WindowBounds {
    pub outer: RECT,
    pub visible: RECT,
    pub client: RECT,
}

impl WindowBounds {
    /// 从同一份物理客户区测量取得实际宽高，供调整、移动和预览使用。
    pub(crate) fn client_size(&self) -> (i32, i32) {
        (
            self.client.right - self.client.left,
            self.client.bottom - self.client.top,
        )
    }
}

// 只返回可以共用的细边框，顶部标题区域不能当成可重叠边框。
// HWND 为 Win32 不透明系统句柄，不作为 Rust 裸指针解引用。
#[allow(clippy::not_unsafe_ptr_arg_deref)]
pub fn frame(hwnd: HWND, bounds: &WindowBounds) -> crate::multi_layout_math::FrameInsets {
    let left = (bounds.client.left - bounds.visible.left).clamp(0, 16);
    let right = (bounds.visible.right - bounds.client.right).clamp(0, 16);
    let bottom = (bounds.visible.bottom - bounds.client.bottom).clamp(0, 16);
    let mut thickness = 0_u32;
    let result = unsafe {
        DwmGetWindowAttribute(
            hwnd,
            DWMWA_VISIBLE_FRAME_BORDER_THICKNESS as u32,
            (&mut thickness as *mut u32).cast(),
            std::mem::size_of::<u32>() as u32,
        )
    };
    let top = if result >= 0 {
        (thickness as i32).clamp(0, 16)
    } else {
        left.min(right).min(bottom)
    };
    crate::multi_layout_math::FrameInsets {
        left,
        top: top.min((bounds.client.top - bounds.visible.top).max(0)),
        right,
        bottom,
    }
}

// DWM 不可用时退回窗口外框；不修改游戏状态。
// HWND 为 Win32 不透明系统句柄，不作为 Rust 裸指针解引用。
#[allow(clippy::not_unsafe_ptr_arg_deref)]
pub fn bounds(hwnd: HWND) -> Result<WindowBounds, String> {
    let mut outer = RECT::default();
    if unsafe { GetWindowRect(hwnd, &mut outer) } == 0 {
        return Err("无法读取游戏窗口边界。".into());
    }
    let mut visible = RECT::default();
    let result = unsafe {
        DwmGetWindowAttribute(
            hwnd,
            DWMWA_EXTENDED_FRAME_BOUNDS as u32,
            (&mut visible as *mut RECT).cast(),
            std::mem::size_of::<RECT>() as u32,
        )
    };
    if result < 0 || visible.right <= visible.left || visible.bottom <= visible.top {
        visible = outer;
    }
    let mut client = RECT::default();
    // SAFETY: hwnd 由调用者核实，client 是当前栈上的可写矩形。
    if unsafe { GetClientRect(hwnd, &mut client) } == 0 {
        return Err("无法读取游戏画面区域。".into());
    }
    // SAFETY: Win32 支持用两个点映射 RECT，空目标表示屏幕；一次转换避免两个角取到不同位置。
    let mapping_failed = unsafe {
        SetLastError(0);
        MapWindowPoints(
            hwnd,
            std::ptr::null_mut(),
            (&mut client as *mut RECT).cast(),
            2,
        ) == 0
            && GetLastError() != 0
    };
    if mapping_failed {
        return Err("无法读取游戏画面边界。".into());
    }
    Ok(WindowBounds {
        outer,
        visible,
        client,
    })
}

#[derive(Serialize)]
pub struct InstanceGeometry {
    id: String,
    width: i32,
    height: i32,
    left: i32,
    top: i32,
    client_width: i32,
    client_height: i32,
    border_left: i32,
    border_right: i32,
    // 当前系统显示器归属，与保存的目标显示器区分。
    monitor_id: String,
    // 顶部细边框与标题栏高度分开，标题栏不能被相邻游戏覆盖。
    border_top: i32,
    border_bottom: i32,
    title_height: i32,
    // 当前是否处于最大化态，避免前端用最大化外框污染常规边框缓存或撑爆计划预览。
    maximized: bool,
}

// 查询本工具启动及核实恢复的窗口，提供当前尺寸、位置及显示器。
pub fn list_instance_geometries(
    ids: Vec<String>,
    state: &LaunchState,
) -> Result<Vec<InstanceGeometry>, String> {
    if ids.len() > 50 {
        return Err("窗口数量超出限制。".into());
    }
    let _dpi = DpiScope::new()?;
    // statuses 是同轮身份快照；windows 一次枚举全部目标，坐标仍逐窗实时读取。
    let statuses = ids
        .into_iter()
        .map(|id| instance_status(id.clone(), state).map(|status| (id, status)))
        .collect::<Result<Vec<_>, _>>()?;
    let pids: Vec<_> = statuses
        .iter()
        .filter_map(|(_, status)| status.pid)
        .collect();
    let windows = crate::multi_window_search::find(&pids);
    let mut result = Vec::new();
    for (id, status) in statuses {
        // 最小化窗口客户区为零，跳过实时几何上报以免触发前端整批几何校验失败。
        if let Some(hwnd) = status.pid.and_then(|pid| windows.get(&pid).copied())
            && unsafe { IsIconic(hwnd) == 0 }
        {
            result.push(geometry(id, hwnd)?);
        }
    }
    Ok(result)
}

/// id 是已核实的实例，hwnd 是它的主窗口；返回完整物理几何，测量失败明确报错。
pub(crate) fn geometry(id: String, hwnd: HWND) -> Result<InstanceGeometry, String> {
    let measured = bounds(hwnd)?;
    geometry_measured(id, hwnd, &measured)
}

/// measured为当前操作刚核实的边界；复用本轮测量，装饰及显示器仍取当前值，不跨操作缓存。
pub(crate) fn geometry_measured(
    id: String,
    hwnd: HWND,
    measured: &WindowBounds,
) -> Result<InstanceGeometry, String> {
    let visible = measured.visible;
    let client = measured.client;
    let (client_width, client_height) = measured.client_size();
    let frame = frame(hwnd, measured);
    Ok(InstanceGeometry {
        id,
        width: visible.right - visible.left,
        height: visible.bottom - visible.top,
        left: visible.left,
        top: visible.top,
        client_width,
        client_height,
        monitor_id: crate::multi_monitors::id_for_window(hwnd)?,
        border_left: frame.left,
        border_right: frame.right,
        border_top: frame.top,
        border_bottom: frame.bottom,
        title_height: (client.top - visible.top - frame.top).max(0),
        // SAFETY: hwnd 由调用者核实归属，IsZoomed 仅读取窗口最大化状态。
        maximized: unsafe { IsZoomed(hwnd) != 0 },
    })
}

#[cfg(test)]
mod tests {
    /// 验证 geometry 如实上报窗口的最大化与还原状态。
    #[cfg(feature = "win32-desktop-tests")]
    #[test]
    fn geometry_reports_maximized_state_transitions() {
        use super::*;
        use crate::multi_test_window::Fixture;
        use windows_sys::Win32::UI::WindowsAndMessaging::{SW_MAXIMIZE, SW_RESTORE, ShowWindow};
        let fixture = Fixture::new();
        let _dpi = DpiScope::new().unwrap();
        assert!(!geometry("win".into(), fixture.hwnd).unwrap().maximized);
        // SAFETY: fixture.hwnd 由本测试独占创建与销毁。
        unsafe { ShowWindow(fixture.hwnd, SW_MAXIMIZE) };
        std::thread::sleep(std::time::Duration::from_millis(40));
        assert!(geometry("win".into(), fixture.hwnd).unwrap().maximized);
        unsafe { ShowWindow(fixture.hwnd, SW_RESTORE) };
        std::thread::sleep(std::time::Duration::from_millis(40));
        assert!(!geometry("win".into(), fixture.hwnd).unwrap().maximized);
    }
}
