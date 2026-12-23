// 自适应网格模式下按目标显示器真实 DPI 装饰框自动缩放运行中窗口与未启动占位尺寸。
use crate::{
    multi_layout_math::{FrameInsets, GridOptions, GridStyle, WindowSize, autofit_client_size},
    multi_window_bounds::{self, WindowBounds},
    multi_window_resize,
};
use std::collections::HashMap;
use windows_sys::Win32::Foundation::{HWND, RECT};

/// 当处于自适应网格模式时，按各窗口实测 DPI 标题栏与边框计算单元格目标客户区并精确缩放。
/// 不修改持久化配置文件，仅用于本次网格排列与实时测量。
#[allow(clippy::too_many_arguments)]
pub(super) fn apply_if_autofit(
    work: RECT,
    mode: &str,
    columns: usize,
    gap: i32,
    margin: i32,
    grid: GridOptions,
    windows: &mut [WindowSize],
    handles: &[(usize, HWND)],
    measured: &mut [WindowBounds],
    frames: &mut [FrameInsets],
) -> Result<(), String> {
    if mode != "grid" || grid.style != GridStyle::Autofit {
        return Ok(());
    }
    let count = windows.len();
    let active_pos: HashMap<usize, usize> = handles
        .iter()
        .enumerate()
        .map(|(pos, (idx, _))| (*idx, pos))
        .collect();
    for index in 0..count {
        let frame = frames[index];
        if let Some(&pos) = active_pos.get(&index) {
            let hwnd = handles[pos].1;
            let current = measured[pos];
            let (cur_cw, cur_ch) = current.client_size();
            let extra_w = (current.visible.right - current.visible.left - cur_cw).max(0);
            let extra_h = (current.visible.bottom - current.visible.top - cur_ch).max(0);
            let (target_cw, target_ch) = autofit_client_size(
                work,
                count,
                index,
                columns,
                gap,
                margin,
                extra_w,
                extra_h,
                frame,
                grid.keep_aspect,
            )?;
            let updated = if (cur_cw, cur_ch) == (target_cw, target_ch) {
                current
            } else {
                multi_window_resize::exact(hwnd, target_cw, target_ch, false, Default::default())
                    .map(|confirmed| confirmed.bounds)
                    .map_err(|error| format!("第 {} 个窗口自适应缩放失败：{error}", index + 1))?
            };
            windows[index].width = updated.visible.right - updated.visible.left;
            windows[index].height = updated.visible.bottom - updated.visible.top;
            frames[index] = multi_window_bounds::frame(hwnd, &updated);
            measured[pos] = updated;
        } else {
            let extra_w = frame.left + frame.right;
            let extra_h = frame.top + frame.bottom;
            let (target_cw, target_ch) = autofit_client_size(
                work,
                count,
                index,
                columns,
                gap,
                margin,
                extra_w,
                extra_h,
                frame,
                grid.keep_aspect,
            )?;
            windows[index].width = target_cw + extra_w;
            windows[index].height = target_ch + extra_h;
        }
    }
    Ok(())
}
