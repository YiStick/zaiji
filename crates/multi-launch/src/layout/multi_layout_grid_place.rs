// 整齐网格三模式（紧凑集中 / 均分列槽 / 自适应网格）的纯坐标排布实现，与前端预览 100% 同构。
use super::grid::{GridAlign, GridOptions, GridStyle, align_in_span, slot_span};
use super::{
    FrameInsets, WindowSize, autofit_horizontal_insets, autofit_vertical_inset, shared_border,
    shared_vertical_border,
};
use windows_sys::Win32::Foundation::RECT;

/// 计算整齐网格三模式下的全部窗口目标外框坐标，保持与前端预览算法完全同构。
pub fn grid_positions(
    work: RECT,
    windows: &[WindowSize],
    frames: &[FrameInsets],
    columns: usize,
    gap: i32,
    margin: i32,
    options: GridOptions,
) -> Result<Vec<(i32, i32)>, String> {
    if windows.is_empty() {
        return Ok(Vec::new());
    }
    if columns == 0 {
        return Err("网格列数不能为 0。".into());
    }
    let work_w = work.right - work.left;
    let work_h = work.bottom - work.top;
    let usable_w = (work_w - 2 * margin).max(1);
    let usable_h = (work_h - 2 * margin).max(1);
    let rows = windows.len().div_ceil(columns).max(1);
    if options.style == GridStyle::Autofit {
        let mut points = Vec::with_capacity(windows.len());
        for (i, window) in windows.iter().enumerate() {
            let frame = frames.get(i).copied().unwrap_or_default();
            let (col, row) = (i % columns, i / columns);
            let (sl, sr) = slot_span(work.left + margin, usable_w, columns, gap, col);
            let (st, sb) = slot_span(work.top + margin, usable_h, rows, gap, row);
            let (h_left, h_right) = autofit_horizontal_insets(col, columns, frame, gap, margin);
            let v_inset = autofit_vertical_inset(row, rows, frame, gap, margin);
            let vis_w = window.width - h_left - h_right;
            let vis_h = window.height - v_inset;
            let vis_x = align_in_span(sl, sr, vis_w, options.align_x);
            let vis_y = align_in_span(st, sb, vis_h, options.align_y);
            points.push((vis_x - h_left, vis_y.max(work.top + margin)));
        }
        return Ok(points);
    }

    let mut points = vec![(0, 0); windows.len()];
    let mut y = work.top + margin;
    let mut prev_row_bottom = y;
    let mut prev_row_border = 0;

    for row_idx in 0..rows {
        let start = row_idx * columns;
        let end = (start + columns).min(windows.len());
        if row_idx > 0 {
            let next_top = (start..end)
                .map(|i| frames.get(i).copied().unwrap_or_default().top)
                .min()
                .unwrap_or(0);
            y = prev_row_bottom - shared_vertical_border(prev_row_border, next_top, gap) + gap;
        }
        let mut row_bottom = y;
        let mut row_border = 0;

        if options.style == GridStyle::Columns {
            for i in start..end {
                let frame = frames.get(i).copied().unwrap_or_default();
                let window = &windows[i];
                let (sl, sr) = slot_span(work.left + margin, usable_w, columns, gap, i - start);
                let vis_w = window.width - frame.left - frame.right;
                let max_vis_x = (work.right - margin - vis_w).max(work.left + margin);
                let vis_x = align_in_span(sl, sr, vis_w, options.align_x)
                    .clamp(work.left + margin, max_vis_x);
                points[i] = (vis_x - frame.left, y);
            }
        } else {
            place_compact_row(
                work,
                usable_w,
                windows,
                frames,
                start,
                end,
                y,
                gap,
                margin,
                options.align_x,
                &mut points,
            );
        }

        for (i, window) in windows.iter().enumerate().take(end).skip(start) {
            let frame = frames.get(i).copied().unwrap_or_default();
            let bottom = y + window.height;
            if bottom > row_bottom {
                row_bottom = bottom;
                row_border = frame.bottom;
            } else if bottom == row_bottom {
                row_border = row_border.min(frame.bottom);
            }
        }
        prev_row_bottom = row_bottom;
        prev_row_border = row_border;
    }

    let total_h =
        prev_row_bottom - (work.top + margin) - if margin == 0 { prev_row_border } else { 0 };
    let shift_y = match options.align_y {
        GridAlign::Start => 0,
        GridAlign::Center => ((usable_h - total_h) / 2).max(0),
        GridAlign::End => (usable_h - total_h).max(0),
    };
    if shift_y != 0 {
        for point in &mut points {
            point.1 += shift_y;
        }
    }
    Ok(points)
}

/// 紧凑集中模式单行排布：相邻窗口按细边框或间距紧贴，整行再按 align_x 对齐工作区。
#[allow(clippy::too_many_arguments)]
fn place_compact_row(
    work: RECT,
    usable_w: i32,
    windows: &[WindowSize],
    frames: &[FrameInsets],
    start: usize,
    end: usize,
    y: i32,
    gap: i32,
    margin: i32,
    align_x: GridAlign,
    points: &mut [(i32, i32)],
) {
    if start >= end || end > windows.len() || end > points.len() {
        return;
    }
    let mut cursor_x = work.left + margin;
    let mut prev_right = 0;
    for i in start..end {
        let frame = frames.get(i).copied().unwrap_or_default();
        if i == start && margin == 0 {
            cursor_x -= frame.left;
        } else if i > start {
            cursor_x -= shared_border(prev_right, frame.left, gap);
        }
        points[i] = (cursor_x, y);
        cursor_x += windows[i].width + gap;
        prev_right = frame.right;
    }
    let first_frame = frames.get(start).copied().unwrap_or_default();
    let last_frame = frames.get(end - 1).copied().unwrap_or_default();
    let row_left = points[start].0 + if margin == 0 { first_frame.left } else { 0 };
    let row_right =
        points[end - 1].0 + windows[end - 1].width - if margin == 0 { last_frame.right } else { 0 };
    let row_span = row_right - row_left;
    let shift_x = match align_x {
        GridAlign::Start => 0,
        GridAlign::Center => ((usable_w - row_span) / 2).max(0),
        GridAlign::End => (usable_w - row_span).max(0),
    };
    if shift_x != 0 {
        for point in &mut points[start..end] {
            point.0 += shift_x;
        }
    }
}
