//! 纯享模式的 Win32 样式读写、HWND 属性持久化、DWM 圆角控制与工作区回正辅助。

use crate::{
    multi_layout_math::FrameInsets,
    multi_window_bounds::{WindowBounds, bounds},
};
use windows::core::PCWSTR;
use windows_sys::Win32::{
    Foundation::{GetLastError, HWND, RECT, SetLastError},
    Graphics::Dwm::{DWMWA_WINDOW_CORNER_PREFERENCE, DwmSetWindowAttribute},
    UI::WindowsAndMessaging::{
        GetPropW, GetWindowLongW, RemovePropW, SWP_FRAMECHANGED, SWP_NOACTIVATE, SWP_NOMOVE,
        SWP_NOOWNERZORDER, SWP_NOSIZE, SWP_NOZORDER, SetPropW, SetWindowLongW, SetWindowPos,
    },
};

// Win10 不支持 DWMWA_WINDOW_CORNER_PREFERENCE 时返回 E_INVALIDARG，静默忽略。
const E_INVALIDARG: i32 = 0x8007_0057_u32 as i32;

/// 读取指定 HWND 上本模块保存的样式位标记；未记录时返回零。
pub(super) fn prop_bits(hwnd: HWND, prop: PCWSTR) -> u32 {
    // SAFETY: 属性值是本模块写入的样式位整数，不作为指针解引用。
    unsafe { GetPropW(hwnd, prop.as_ptr()) }.addr() as u32
}

/// 将非零样式位写入指定 HWND 属性；bits 为零时跳过写入。
pub(super) fn set_prop_bits(hwnd: HWND, prop: PCWSTR, bits: u32) -> Result<(), String> {
    if bits == 0 {
        return Ok(());
    }
    // marker 将样式位编码为无来源地址的非空句柄，仅作整数标记使用。
    let marker = std::ptr::without_provenance_mut(bits as usize);
    // SAFETY: prop 为模块静态宽字符串，marker 为非零样式位标记。
    if unsafe { SetPropW(hwnd, prop.as_ptr(), marker) } == 0 {
        Err(format!(
            "无法记录纯享模式原样式：{}",
            std::io::Error::last_os_error()
        ))
    } else {
        Ok(())
    }
}

/// 移除指定 HWND 上已存在的样式位属性；属性本就不存在时直接成功。
pub(super) fn remove_prop(hwnd: HWND, prop: PCWSTR) -> Result<(), String> {
    // SAFETY: 仅查询与移除本模块写入的样式位属性，不包含需要释放的对象。
    if unsafe { GetPropW(hwnd, prop.as_ptr()) }.is_null() {
        return Ok(());
    }
    if unsafe { RemovePropW(hwnd, prop.as_ptr()) }.is_null() {
        Err(format!(
            "无法清理纯享模式原样式记录：{}",
            std::io::Error::last_os_error()
        ))
    } else {
        Ok(())
    }
}

/// 读取窗口的 GWL_STYLE 或 GWL_EXSTYLE 数值。
pub(super) fn get_long(hwnd: HWND, index: i32) -> Result<u32, String> {
    // SAFETY: 只读查询公开窗口样式，通过清零末次错误区分合法零值与失败。
    unsafe { SetLastError(0) };
    let value = unsafe { GetWindowLongW(hwnd, index) };
    if value == 0 && unsafe { GetLastError() } != 0 {
        Err(format!(
            "无法读取窗口样式：{}",
            std::io::Error::last_os_error()
        ))
    } else {
        Ok(value as u32)
    }
}

/// 写入窗口的 GWL_STYLE 或 GWL_EXSTYLE 数值。
pub(super) fn write_long(hwnd: HWND, index: i32, value: u32) -> Result<(), String> {
    // SAFETY: 只写入公开样式位数值，不修改窗口过程或用户指针。
    unsafe { SetLastError(0) };
    let previous = unsafe { SetWindowLongW(hwnd, index, value as i32) };
    if previous == 0 && unsafe { GetLastError() } != 0 {
        Err(format!(
            "无法设置窗口样式：{}",
            std::io::Error::last_os_error()
        ))
    } else {
        Ok(())
    }
}

/// 设置 DWM 圆角策略（DWMWCP_DONOTROUND 或 DWMWCP_DEFAULT）；Win10 不支持时忽略。
pub(super) fn set_corner_preference(hwnd: HWND, preference: u32) -> Result<(), String> {
    // result 是 DWM 返回的 HRESULT；Win10 返回 E_INVALIDARG 时直接视为兼容跳过。
    // SAFETY: hwnd 已核实归属，preference 地址与尺寸在同步调用期间有效。
    let result = unsafe {
        DwmSetWindowAttribute(
            hwnd,
            DWMWA_WINDOW_CORNER_PREFERENCE as u32,
            (&preference as *const u32).cast(),
            std::mem::size_of::<u32>() as u32,
        )
    };
    if result >= 0 || result == E_INVALIDARG {
        Ok(())
    } else {
        Err(format!(
            "无法设置窗口圆角策略（HRESULT 0x{:08X}）。",
            result as u32
        ))
    }
}

/// 刷新窗口非客户区；outer 非空时同步更新目标物理外框矩形（挂起窗口直接跳过防同步阻塞）。
pub(super) fn refresh_frame(hwnd: HWND, outer: Option<RECT>) -> Result<(), String> {
    if !crate::multi_window_responsive::is_responsive_window(hwnd) {
        return Err("目标游戏窗口暂未响应，已跳过边框刷新。".into());
    }
    // flags 保留原 Z 序与前台焦点，仅在提供 outer 时改写位置与宽高。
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
    // SAFETY: hwnd 已核实归属，SetWindowPos 仅接收物理坐标和公开窗口标志。
    if unsafe { SetWindowPos(hwnd, std::ptr::null_mut(), x, y, width, height, flags) } == 0 {
        Err(format!(
            "无法刷新窗口边框：{}",
            std::io::Error::last_os_error()
        ))
    } else {
        Ok(())
    }
}

/// 切换边框后以实测非客户区差值反推外框，保持切换前游戏画面客户区位置与精确宽高。
pub(super) fn restore_client_bounds(hwnd: HWND, before: WindowBounds) -> Result<(), String> {
    // after 与 before 同处于物理 DPI 坐标系，用于抵消标题栏或边框增减导致的客户区偏移。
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
    // 若系统边框切换产生 1px 级残差，复用精确尺寸调整确保客户区宽高不变。
    let (width, height) = before.client_size();
    if bounds(hwnd)?.client_size() != (width, height) {
        crate::multi_window_resize::exact(hwnd, width, height, false, Default::default())?;
    }
    Ok(())
}

/// 计算恢复标题栏后的可见左上角坐标；任一轴超出工作区时逐轴独立钳制，确保标题栏不顶出上边缘。
pub(super) fn clamp_visible_origin(work: RECT, visible: RECT, insets: FrameInsets) -> (i32, i32) {
    let visible_w = visible.right - visible.left;
    let visible_h = visible.bottom - visible.top;
    if let Some((left, right, top, bottom)) =
        crate::multi_window_limits::limits(work, visible_w, visible_h, insets, 0)
    {
        return (
            visible.left.clamp(left, right),
            visible.top.clamp(top, bottom),
        );
    }
    let min_left = i64::from(work.left) - i64::from(insets.left);
    let max_left = i64::from(work.right) - i64::from(visible_w) + i64::from(insets.right);
    let min_top = i64::from(work.top);
    let max_top = i64::from(work.bottom) - i64::from(visible_h) + i64::from(insets.bottom);
    let clamp_axis = |current: i32, min: i64, max: i64| -> i32 {
        let clamped = if min <= max {
            i64::from(current).clamp(min, max)
        } else {
            i64::from(current).max(min)
        };
        clamped.clamp(i64::from(i32::MIN), i64::from(i32::MAX)) as i32
    };
    (
        clamp_axis(visible.left, min_left, max_left),
        clamp_axis(visible.top, min_top, max_top),
    )
}

/// 关闭纯享模式恢复标题栏后，将可见外框钳制回所在显示器工作区，防止标题栏顶出屏幕上方。
pub(super) fn clamp_into_work_area(hwnd: HWND) -> Result<(), String> {
    // measured 为恢复标题栏后的实时物理边界；work 为所在显示器工作区。
    let measured = bounds(hwnd)?;
    let work = crate::multi_monitors::work_for_window(hwnd)?;
    let insets = crate::multi_window_bounds::frame(hwnd, &measured);
    let (x, y) = clamp_visible_origin(work, measured.visible, insets);
    if x == measured.visible.left && y == measured.visible.top {
        return Ok(());
    }
    let (outer_x, outer_y) = crate::multi_layout_prepare::outer_for_visible((x, y), &measured)?;
    // SAFETY: 仅平移物理外框坐标，保留尺寸与 Z 序，不触发额外客户区缩放。
    let flags = SWP_NOSIZE | SWP_NOACTIVATE | SWP_NOOWNERZORDER | SWP_NOZORDER;
    if unsafe { SetWindowPos(hwnd, std::ptr::null_mut(), outer_x, outer_y, 0, 0, flags) } == 0 {
        return Err(format!(
            "无法将恢复标题栏后的窗口拉回工作区：{}",
            std::io::Error::last_os_error()
        ));
    }
    Ok(())
}
