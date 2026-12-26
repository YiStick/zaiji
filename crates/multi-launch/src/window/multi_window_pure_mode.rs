//! 游戏纯享模式：去除托管主窗标题栏与可调边框，同时保留任务栏图标、Alt+Tab 与最小化能力。

use crate::{
    multi_layout::DpiScope, multi_window_bounds::bounds, multi_window_operation::WindowOperation,
};
use windows::core::{PCWSTR, w};
use windows_sys::Win32::{
    Foundation::HWND,
    Graphics::Dwm::{DWMWCP_DEFAULT, DWMWCP_DONOTROUND},
    UI::WindowsAndMessaging::{
        GWL_EXSTYLE, GWL_STYLE, IsIconic, IsZoomed, WS_CAPTION, WS_EX_CLIENTEDGE,
        WS_EX_DLGMODALFRAME, WS_EX_STATICEDGE, WS_EX_WINDOWEDGE, WS_MAXIMIZEBOX, WS_MINIMIZEBOX,
        WS_SYSMENU, WS_THICKFRAME,
    },
};

#[path = "multi_window_pure_win32.rs"]
mod win32;

// 按 HWND 记录被纯享模式剥离的原始样式位与扩展样式位，跨重启仍可精确还原。
const PURE_STYLE_PROP: PCWSTR = w!("Zaiji.MultiLaunch.PureStyle.v1");
const PURE_EXSTYLE_PROP: PCWSTR = w!("Zaiji.MultiLaunch.PureExStyle.v1");
// 仅对具备标准标题栏三键前提的主窗启用，跳过非游戏弹窗与工具浮窗。
const CAPTION_WINDOW: u32 = WS_CAPTION | WS_SYSMENU | WS_MINIMIZEBOX;
// 剥离标题栏、可调边框与最大化按钮，保留 WS_SYSMENU | WS_MINIMIZEBOX 以维持任务栏交互。
pub(crate) const PURE_STRIP_STYLE: u32 = WS_CAPTION | WS_THICKFRAME | WS_MAXIMIZEBOX;
// 剥离可能残留的非客户区立体边框扩展样式位。
pub(crate) const PURE_STRIP_EXSTYLE: u32 =
    WS_EX_DLGMODALFRAME | WS_EX_WINDOWEDGE | WS_EX_CLIENTEDGE | WS_EX_STATICEDGE;

/// 判断目标窗口当前是否处于纯享模式（以 PureStyle.v1 窗口属性为准）。
pub(crate) fn is_pure_mode_window(hwnd: HWND) -> bool {
    win32::prop_bits(hwnd, PURE_STYLE_PROP) != 0
}

/// 在调用方已核实的托管主窗上启用或关闭纯享模式；关闭且未启用时零写入快返回。
pub(crate) fn apply(hwnd: HWND, enabled: bool) -> Result<(), String> {
    apply_with_reconcile(
        hwnd,
        enabled,
        crate::multi_window_size_lock::preference::apply_configured,
    )
}

/// 测试辅助：以显式固定尺寸策略执行纯享模式切换，避免测试间修改全局静态偏好。
#[cfg(test)]
#[cfg(feature = "win32-desktop-tests")]
pub(crate) fn apply_with_size_lock(
    hwnd: HWND,
    enabled: bool,
    locked: Option<bool>,
) -> Result<(), String> {
    apply_with_reconcile(hwnd, enabled, |target| {
        crate::multi_window_size_lock::apply_policy(target, locked)
    })
}

/// 按目标开关切换纯享模式，关闭时通过 reconcile 与当前固定尺寸策略对齐。
fn apply_with_reconcile(
    hwnd: HWND,
    enabled: bool,
    reconcile: impl FnOnce(HWND) -> Result<(), String>,
) -> Result<(), String> {
    if enabled {
        enable_pure(hwnd)
    } else {
        disable_pure(hwnd, reconcile)
    }
}

/// 为托管主窗启用纯享模式：先还原最大化、记录原位、剥离标题栏与圆角并保持客户区宽高。
fn enable_pure(hwnd: HWND) -> Result<(), String> {
    let already_pure = is_pure_mode_window(hwnd);
    let initial_style = win32::get_long(hwnd, GWL_STYLE)?;
    let initial_ex = win32::get_long(hwnd, GWL_EXSTYLE)?;
    // 非纯享窗且不具备标准标题栏前提时跳过，避免误伤弹窗或工具窗。
    if !already_pure && initial_style & CAPTION_WINDOW != CAPTION_WINDOW {
        return Ok(());
    }
    if already_pure && initial_style & PURE_STRIP_STYLE == 0 && initial_ex & PURE_STRIP_EXSTYLE == 0
    {
        return Ok(());
    }
    let operation = WindowOperation::claim(hwnd)?;
    let _dpi = DpiScope::new()?;
    // SAFETY: hwnd 为调用方已核实的受管窗口句柄，IsIconic 与 IsZoomed 仅执行只读状态查询。
    if unsafe { IsIconic(hwnd) == 0 && IsZoomed(hwnd) != 0 } {
        crate::multi_layout_prepare::restore_normal(hwnd)?;
    }
    let already_pure = is_pure_mode_window(hwnd);
    let current = win32::get_long(hwnd, GWL_STYLE)?;
    let current_ex = win32::get_long(hwnd, GWL_EXSTYLE)?;
    if !already_pure && current & CAPTION_WINDOW != CAPTION_WINDOW {
        return Ok(());
    }
    if already_pure && current & PURE_STRIP_STYLE == 0 && current_ex & PURE_STRIP_EXSTYLE == 0 {
        return Ok(());
    }
    // SAFETY: hwnd 仍受 WindowOperation 互斥保护，IsIconic 仅执行无副作用只读查询。
    let before = (unsafe { IsIconic(hwnd) == 0 })
        .then(|| bounds(hwnd))
        .transpose()?;
    // 合并固定尺寸模块记录的 WS_THICKFRAME，确保先锁尺寸再开纯享、再解锁后仍能精确还原。
    let resize_stored = crate::multi_window_size_lock::stored_edge_resize(hwnd);
    let prev_style_prop = win32::prop_bits(hwnd, PURE_STYLE_PROP);
    let prev_ex_prop = win32::prop_bits(hwnd, PURE_EXSTYLE_PROP);
    let recorded_style = (prev_style_prop | current | resize_stored) & PURE_STRIP_STYLE;
    let recorded_ex = (prev_ex_prop | current_ex) & PURE_STRIP_EXSTYLE;
    win32::set_prop_bits(hwnd, PURE_STYLE_PROP, recorded_style)?;
    if let Err(error) = win32::set_prop_bits(hwnd, PURE_EXSTYLE_PROP, recorded_ex) {
        if !already_pure {
            let _ = win32::remove_prop(hwnd, PURE_STYLE_PROP);
        }
        return Err(error);
    }
    let wanted_style = current & !PURE_STRIP_STYLE;
    let wanted_ex = current_ex & !PURE_STRIP_EXSTYLE;
    let applied = apply_style_pair(hwnd, current, wanted_style, current_ex, wanted_ex)
        .and_then(|()| win32::set_corner_preference(hwnd, DWMWCP_DONOTROUND as u32))
        .and_then(|()| win32::refresh_frame(hwnd, None))
        .and_then(|()| before.map_or(Ok(()), |rect| win32::restore_client_bounds(hwnd, rect)));
    if let Err(error) = applied {
        let _ = apply_style_pair(hwnd, wanted_style, current, wanted_ex, current_ex);
        let _ = win32::set_corner_preference(hwnd, DWMWCP_DEFAULT as u32);
        let _ = win32::refresh_frame(hwnd, before.map(|rect| rect.outer));
        if !already_pure {
            let _ = win32::remove_prop(hwnd, PURE_STYLE_PROP);
            let _ = win32::remove_prop(hwnd, PURE_EXSTYLE_PROP);
        }
        return Err(error);
    }
    if before.is_some() {
        crate::multi_window_maximize::record_normal(hwnd);
    }
    drop(operation);
    crate::multi_window_caption::refresh(hwnd);
    Ok(())
}

/// 关闭纯享模式：还原原样式与默认圆角、保持客户区并拉回工作区，再与固定尺寸和图钉对齐。
fn disable_pure(
    hwnd: HWND,
    reconcile: impl FnOnce(HWND) -> Result<(), String>,
) -> Result<(), String> {
    if !is_pure_mode_window(hwnd) {
        return Ok(());
    }
    let operation = WindowOperation::claim(hwnd)?;
    let _dpi = DpiScope::new()?;
    let stored_style = win32::prop_bits(hwnd, PURE_STYLE_PROP) & PURE_STRIP_STYLE;
    if stored_style == 0 {
        return Ok(());
    }
    let stored_ex = win32::prop_bits(hwnd, PURE_EXSTYLE_PROP) & PURE_STRIP_EXSTYLE;
    let current = win32::get_long(hwnd, GWL_STYLE)?;
    let current_ex = win32::get_long(hwnd, GWL_EXSTYLE)?;
    // SAFETY: hwnd 受 WindowOperation 保护，IsIconic 与 IsZoomed 仅只读查询当前最小化/最大化位。
    let before = (unsafe { IsIconic(hwnd) == 0 && IsZoomed(hwnd) == 0 })
        .then(|| bounds(hwnd))
        .transpose()?;
    let wanted_style = current | stored_style;
    let wanted_ex = current_ex | stored_ex;
    let restored = apply_style_pair(hwnd, current, wanted_style, current_ex, wanted_ex)
        .and_then(|()| win32::set_corner_preference(hwnd, DWMWCP_DEFAULT as u32))
        .and_then(|()| win32::refresh_frame(hwnd, None))
        .and_then(|()| {
            before.map_or(Ok(()), |rect| {
                win32::restore_client_bounds(hwnd, rect)
                    .and_then(|()| win32::clamp_into_work_area(hwnd))
            })
        });
    if let Err(error) = restored {
        let _ = apply_style_pair(hwnd, wanted_style, current, wanted_ex, current_ex);
        let _ = win32::set_corner_preference(hwnd, DWMWCP_DONOTROUND as u32);
        let _ = win32::refresh_frame(hwnd, before.map(|rect| rect.outer));
        return Err(error);
    }
    win32::remove_prop(hwnd, PURE_STYLE_PROP)?;
    win32::remove_prop(hwnd, PURE_EXSTYLE_PROP)?;
    if before.is_some() {
        crate::multi_window_maximize::record_normal(hwnd);
    }
    drop(operation);
    // 标题栏与 PureStyle.v1 已恢复，无论固定尺寸对齐是否报错都必须刷新图钉状态。
    let reconciled = reconcile(hwnd);
    crate::multi_window_caption::refresh(hwnd);
    reconciled
}

/// 仅在目标样式位发生变化时写入 GWL_STYLE 与 GWL_EXSTYLE，减少无谓系统调用。
fn apply_style_pair(
    hwnd: HWND,
    current_style: u32,
    wanted_style: u32,
    current_ex: u32,
    wanted_ex: u32,
) -> Result<(), String> {
    if current_style != wanted_style {
        win32::write_long(hwnd, GWL_STYLE, wanted_style)?;
    }
    if current_ex != wanted_ex {
        win32::write_long(hwnd, GWL_EXSTYLE, wanted_ex)?;
    }
    Ok(())
}

#[cfg(test)]
#[cfg(feature = "win32-desktop-tests")]
#[path = "multi_window_pure_mode_tests.rs"]
mod tests;
