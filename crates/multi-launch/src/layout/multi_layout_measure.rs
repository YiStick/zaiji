// 排列前测量窗口尺寸、校正 1px 偏差并在移动后核验真实位置与外框尺寸。
use crate::multi_layout_math::{FrameInsets, WindowSize, valid_size};
use crate::{multi_window_bounds, multi_window_resize};
use windows_sys::Win32::Foundation::{HWND, RECT};
use windows_sys::Win32::UI::WindowsAndMessaging::{IsIconic, IsZoomed};

/// 还原最小化/最大化态并收敛目标屏 DPI，测量全部已核实窗口的可见外框和边框。
pub fn prepare_and_measure(
    work: RECT,
    monitor_id: &str,
    windows: &mut [WindowSize],
    handles: &[(usize, HWND)],
    frames: &mut [FrameInsets],
) -> Result<Vec<multi_window_bounds::WindowBounds>, String> {
    let mut measured = Vec::with_capacity(handles.len());
    for (index, hwnd) in handles {
        // SAFETY: hwnd 已由调用方核实归属，仅读取排列前的最大化状态。
        let was_zoomed = unsafe { IsZoomed(*hwnd) != 0 };
        crate::multi_layout_prepare::prepare_on_monitor(*hwnd, work, monitor_id)
            .map_err(|error| format!("第 {} 个窗口：{error}", index + 1))?;
        crate::multi_window_frame::prepare(*hwnd)?;
        let actual = measure_for_layout(*hwnd, &windows[*index], was_zoomed)
            .map_err(|error| format!("第 {} 个窗口：{error}", index + 1))?;
        windows[*index].width = actual.visible.right - actual.visible.left;
        windows[*index].height = actual.visible.bottom - actual.visible.top;
        frames[*index] = multi_window_bounds::frame(*hwnd, &actual);
        measured.push(actual);
    }
    Ok(measured)
}

/// 批量移动后逐窗核实最终可见位置、外框与客户区尺寸，并按需采集几何回传。
pub fn verify_placed(
    windows: &[WindowSize],
    handles: &[(usize, HWND)],
    measured: &[multi_window_bounds::WindowBounds],
    points: &[(i32, i32)],
    capture_geometry: bool,
) -> Result<Vec<multi_window_bounds::InstanceGeometry>, String> {
    let mut geometries = Vec::with_capacity(handles.len());
    for ((index, hwnd), before) in handles.iter().zip(measured) {
        let actual = multi_window_bounds::bounds(*hwnd)?;
        if !kept_geometry(
            &actual,
            points[*index],
            &windows[*index],
            before.client_size(),
        ) {
            return Err(format!("第 {} 个窗口未保持目标位置或尺寸。", index + 1));
        }
        if capture_geometry {
            geometries.push(multi_window_bounds::geometry_measured(
                windows[*index].id.clone(),
                *hwnd,
                &actual,
            )?);
        }
        crate::multi_window_maximize::record_normal_measured(*hwnd, &actual);
    }
    Ok(geometries)
}

/// hwnd 已持有本轮操作锁；普通态仅校正 1 像素偏差，刚从最大化还原时恢复放大前或设定客户区。
fn measure_for_layout(
    hwnd: HWND,
    target: &WindowSize,
    was_zoomed: bool,
) -> Result<multi_window_bounds::WindowBounds, String> {
    // 若刚由最大化还原，优先恢复放大前快照，否则回退本次配置的目标宽高。
    let (width, height) = if was_zoomed {
        crate::multi_window_maximize::snapshot(hwnd).map_or((target.width, target.height), |snap| {
            (snap.client_width, snap.client_height)
        })
    } else {
        (target.width, target.height)
    };
    let actual = multi_window_bounds::bounds(hwnd)?;
    let (actual_width, actual_height) = actual.client_size();
    let difference = actual_width
        .abs_diff(width)
        .max(actual_height.abs_diff(height));
    // SAFETY: hwnd 已核实归属，这两个 Win32 调用只读取当前显示状态。
    if (difference != 1 && !(was_zoomed && difference > 0))
        || !valid_size(width, height)
        || unsafe { IsIconic(hwnd) != 0 || IsZoomed(hwnd) != 0 }
    {
        return Ok(actual);
    }
    multi_window_resize::exact(hwnd, width, height, false, Default::default())
        .map(|confirmed| confirmed.bounds)
        .map_err(|error| format!("无法校正窗口尺寸偏差：{error}"))
}

/// actual 为最终实测，point/size 是计划外框，client 是排布前核实的客户区宽高。
pub(super) fn kept_geometry(
    actual: &multi_window_bounds::WindowBounds,
    point: (i32, i32),
    size: &WindowSize,
    client: (i32, i32),
) -> bool {
    (actual.visible.left, actual.visible.top) == point
        && actual.visible.right - actual.visible.left == size.width
        && actual.visible.bottom - actual.visible.top == size.height
        && actual.client_size() == client
}
