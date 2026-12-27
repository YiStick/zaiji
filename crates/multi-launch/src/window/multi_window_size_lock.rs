//! 用 Windows 原生窗口样式为受管主窗启用最大化按钮，并按偏好控制边缘拖动缩放。

use crate::{
    multi_layout::DpiScope,
    multi_window_bounds::{WindowBounds, bounds},
    multi_window_operation::WindowOperation,
};
use windows::core::{PCWSTR, w};
use windows_sys::Win32::{
    Foundation::{GetLastError, HWND, RECT, SetLastError},
    UI::WindowsAndMessaging::{
        GWL_STYLE, GetPropW, GetWindowLongW, IsIconic, IsZoomed, RemovePropW, SWP_FRAMECHANGED,
        SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOOWNERZORDER, SWP_NOSIZE, SWP_NOZORDER, SetPropW,
        SetWindowLongW, SetWindowPos, WS_CAPTION, WS_MAXIMIZEBOX, WS_MINIMIZEBOX, WS_SYSMENU,
        WS_THICKFRAME,
    },
};

#[path = "multi_window_size_preference.rs"]
pub mod preference;

// 原样式只记录边缘缩放位，跟随 HWND 生命周期，在崽记重启后仍可恢复此窗口。
const ORIGINAL_STYLE: PCWSTR = w!("Zaiji.MultiLaunch.ResizeStyle.v1");
// 仅对具备标准标题栏三键前提的托管主窗启用最大化按钮，不改动工具窗或无标题栏窗口。
const CAPTION_WINDOW: u32 = WS_CAPTION | WS_SYSMENU | WS_MINIMIZEBOX;
// 固定窗口尺寸仅限制边缘拖动缩放；最大化按钮始终保留，便于斗技时一键放大与还原。
const EDGE_RESIZE: u32 = WS_THICKFRAME;

/// 根据当前样式、已保存的原边缘缩放位与锁定偏好计算目标 Win32 样式。
fn target_style(current: u32, stored: u32, locked: Option<bool>) -> u32 {
    // maximize 仅在标准标题栏主窗上置位；base 保留窗口原有的其他所有样式位。
    let maximize = if current & CAPTION_WINDOW == CAPTION_WINDOW {
        WS_MAXIMIZEBOX
    } else {
        0
    };
    let base = current | maximize;
    match locked {
        Some(true) => base & !EDGE_RESIZE,
        Some(false) => {
            if stored & EDGE_RESIZE != 0 {
                (base & !EDGE_RESIZE) | (stored & EDGE_RESIZE)
            } else {
                base
            }
        }
        None => base,
    }
}

/// hwnd 是调用者已核实的受管窗口，结果只包含该窗口的 Win32 样式。
fn style(hwnd: HWND) -> Result<u32, String> {
    // SAFETY: GWL_STYLE 只读取样式值，零返回值需要通过末次错误区分失败。
    unsafe { SetLastError(0) };
    let value = unsafe { GetWindowLongW(hwnd, GWL_STYLE) };
    if value == 0 && unsafe { GetLastError() } != 0 {
        Err(format!(
            "无法读取窗口样式：{}",
            std::io::Error::last_os_error()
        ))
    } else {
        Ok(value as u32)
    }
}

/// hwnd 已核实归属，value 是保留其他属性的完整 Win32 样式。
fn write_style(hwnd: HWND, value: u32) -> Result<(), String> {
    // SAFETY: 只修改 Windows 公开的 GWL_STYLE 数值，不改变窗口过程和指针。
    unsafe { SetLastError(0) };
    let previous = unsafe { SetWindowLongW(hwnd, GWL_STYLE, value as i32) };
    if previous == 0 && unsafe { GetLastError() } != 0 {
        Err(format!(
            "无法设置窗口样式：{}",
            std::io::Error::last_os_error()
        ))
    } else {
        Ok(())
    }
}

/// hwnd 是受管窗口，outer 为目标物理外框；为空时只刷新非客户区（挂起窗口快速报错防阻塞）。
fn refresh_frame(hwnd: HWND, outer: Option<RECT>) -> Result<(), String> {
    if !crate::multi_window_responsive::is_responsive_window(hwnd) {
        return Err("目标游戏窗口暂未响应，已跳过边框刷新。".into());
    }
    // flags 保留原 Z 序和前台状态，尺寸和位置只在给定外框时修改。
    let flags = SWP_FRAMECHANGED | SWP_NOACTIVATE | SWP_NOOWNERZORDER | SWP_NOZORDER;
    let (x, y, width, height, flags) = if let Some(rect) = outer {
        (
            rect.left,
            rect.top,
            rect.right - rect.left,
            rect.bottom - rect.top,
            flags,
        )
    } else {
        (0, 0, 0, 0, flags | SWP_NOMOVE | SWP_NOSIZE)
    };
    // SAFETY: hwnd 是已核实窗口，SetWindowPos 只接收物理坐标和公开窗口标志。
    if unsafe { SetWindowPos(hwnd, std::ptr::null_mut(), x, y, width, height, flags) } == 0 {
        Err(format!(
            "无法刷新窗口边框：{}",
            std::io::Error::last_os_error()
        ))
    } else {
        Ok(())
    }
}

/// before 是切换前的区域；仅用刷新后的实测边框推算保留客户区所需的外框。
fn restore_client_bounds(hwnd: HWND, before: WindowBounds) -> Result<(), String> {
    // after 的客户区和外框在同一物理坐标系，保留切换前画面的位置与尺寸。
    let after = bounds(hwnd)?;
    refresh_frame(
        hwnd,
        Some(RECT {
            left: before.client.left - (after.client.left - after.outer.left),
            top: before.client.top - (after.client.top - after.outer.top),
            right: before.client.right + (after.outer.right - after.client.right),
            bottom: before.client.bottom + (after.outer.bottom - after.client.bottom),
        }),
    )?;
    // 边框调整后仍以游戏画面精确宽高为准；系统有残差时复用尺寸确认。
    let (width, height) = before.client_size();
    if bounds(hwnd)?.client_size() != (width, height) {
        crate::multi_window_resize::exact(hwnd, width, height, false, Default::default())?;
    }
    Ok(())
}

/// 读取窗口已记录的原始边缘缩放位；未记录时返回零，供纯享模式合并原始样式位。
pub(crate) fn stored_edge_resize(hwnd: HWND) -> u32 {
    // SAFETY: ORIGINAL_STYLE 是本模块专用的非零样式位标记，不作为指针解引用。
    unsafe { GetPropW(hwnd, ORIGINAL_STYLE.as_ptr()) }.addr() as u32 & EDGE_RESIZE
}

/// 在调用者已核实的游戏主窗生效，locked 控制边缘拖动缩放并始终启用最大化按钮。
#[cfg(test)]
#[cfg(feature = "win32-desktop-tests")]
pub(crate) fn apply(hwnd: HWND, locked: bool) -> Result<(), String> {
    apply_policy(hwnd, Some(locked))
}

/// 在调用者已核实的游戏主窗生效；locked 为空时仅确保最大化按钮启用，不改边缘缩放状态。
pub(crate) fn apply_policy(hwnd: HWND, locked: Option<bool>) -> Result<(), String> {
    // 纯享模式窗口已剥离标题栏与可调边框，锁定偏好仅在退出纯享模式时统一对齐。
    if crate::multi_window_pure_mode::is_pure_mode_window(hwnd) {
        return Ok(());
    }
    // 先无锁快速判断当前样式与属性是否已满足目标，避免常规轮询或重复准备产生系统开销。
    let initial = style(hwnd)?;
    // SAFETY: 此属性是本模块专用，保存的整数只表示样式位，不作为指针解引用。
    let initial_prop = unsafe { GetPropW(hwnd, ORIGINAL_STYLE.as_ptr()) };
    let initial_wanted = target_style(initial, initial_prop.addr() as u32, locked);
    let needs_remove = locked == Some(false) && !initial_prop.is_null();
    let needs_record =
        locked == Some(true) && initial_prop.is_null() && (initial & EDGE_RESIZE != 0);
    if initial == initial_wanted && !needs_remove && !needs_record {
        return Ok(());
    }
    let operation = WindowOperation::claim(hwnd)?;
    let _dpi = DpiScope::new()?;
    // current、prop 和 wanted 在同一窗口操作锁下读写，避免覆盖并发尺寸或布局。
    let current = style(hwnd)?;
    // SAFETY: ORIGINAL_STYLE 为静态空结尾宽字符串，返回值仅按位掩码整数读取而不作指针解引用。
    let prop = unsafe { GetPropW(hwnd, ORIGINAL_STYLE.as_ptr()) };
    let stored = prop.addr() as u32 & EDGE_RESIZE;
    let wanted = target_style(current, stored, locked);
    // 仅 WS_THICKFRAME 变化会改变非客户区边框厚度；单独启用最大化按钮无需重算客户区外框。
    let edge_changed = (current ^ wanted) & EDGE_RESIZE != 0;
    // SAFETY: hwnd 已核实且持有 WindowOperation，IsIconic 与 IsZoomed 均为只读查询。
    let before = (edge_changed && unsafe { IsIconic(hwnd) == 0 && IsZoomed(hwnd) == 0 })
        .then(|| bounds(hwnd))
        .transpose()?;
    if locked == Some(true) && prop.is_null() && (current & EDGE_RESIZE != 0) {
        // 先记录本窗原有边缘缩放位，后续关闭锁定时只还原它原来具备的边缘拖动能力。
        let marker = std::ptr::without_provenance_mut((current & EDGE_RESIZE) as usize);
        // SAFETY: 属性值为非零样式位，字符串在模块整个生命周期内有效。
        if unsafe { SetPropW(hwnd, ORIGINAL_STYLE.as_ptr(), marker) } == 0 {
            return Err(format!(
                "无法记录窗口原样式：{}",
                std::io::Error::last_os_error()
            ));
        }
    }
    // re_expand_maximized 记录最大化态下刷新边框后是否需要释放锁并重新铺满工作区。
    let mut re_expand_maximized = false;
    if current != wanted {
        write_style(hwnd, wanted)?;
        if let Err(error) = refresh_frame(hwnd, None)
            .and_then(|()| before.map_or(Ok(()), |before| restore_client_bounds(hwnd, before)))
        {
            // 样式已变更但边框调整失败时尝试还原，保留标记供下一次核实或恢复。
            let _ = write_style(hwnd, current)
                .and_then(|()| refresh_frame(hwnd, before.map(|before| before.outer)));
            return Err(error);
        }
        if before.is_some() {
            crate::multi_window_maximize::record_normal(hwnd);
        // SAFETY: 仅只读复查样式刷新后窗口是否仍处于非最小化的最大化态。
        } else if unsafe { IsIconic(hwnd) == 0 && IsZoomed(hwnd) != 0 } {
            re_expand_maximized = true;
        }
    }
    if locked == Some(false) && !prop.is_null() {
        // SAFETY: 只移除本模块保存的非零样式标记；其中没有需要释放的对象。
        if unsafe { RemovePropW(hwnd, ORIGINAL_STYLE.as_ptr()) }.is_null() {
            return Err(format!(
                "无法清理窗口原样式记录：{}",
                std::io::Error::last_os_error()
            ));
        }
    }
    drop(operation);
    if re_expand_maximized {
        crate::multi_window_maximize::on_maximized(hwnd);
    }
    Ok(())
}

#[cfg(test)]
#[path = "multi_window_size_lock_tests.rs"]
mod tests;
