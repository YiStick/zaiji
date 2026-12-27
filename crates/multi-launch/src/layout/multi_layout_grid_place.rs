// 整齐网格三模式（紧凑集中 / 均分列槽 / 自适应网格）的纯坐标排布实现，与前端预览 100% 同构。
use super::grid::{GridAlign, GridOptions, GridStyle, align_in_span, slot_span};
use super::{
    FrameInsets, WORK_COORD_LIMIT, WindowSize, autofit_horizontal_insets, autofit_vertical_inset,
    clamp_i32, shared_border, shared_vertical_border, valid_work_rect,
};
use windows_sys::Win32::Foundation::RECT;

/// 计算整齐网格三模式下的全部窗口目标外框坐标，全程在 `i64` 域消除减法溢出并与前端预览完全同构。
pub fn grid_positions(
    work: RECT,
    windows: &[WindowSize],
    frames: &[FrameInsets],
    columns: usize,
    gap: i32,
    margin: i32,
    options: GridOptions,
) -> Result<Vec<(i32, i32)>, String> {
    if !valid_work_rect(work) || gap < 0 || margin < 0 {
        return Err("目标显示器工作区尺寸或留白参数无效。".into());
    }
    if windows.is_empty() {
        return Ok(Vec::new());
    }
    if columns == 0 || columns > WORK_COORD_LIMIT as usize {
        return Err("网格列数无效。".into());
    }
    let margin64 = i64::from(margin);
    let origin_x = clamp_i32(i64::from(work.left) + margin64);
    let origin_y = clamp_i32(i64::from(work.top) + margin64);
    let usable_w = clamp_i32((i64::from(work.right) - i64::from(work.left) - 2 * margin64).max(1));
    let usable_h = clamp_i32((i64::from(work.bottom) - i64::from(work.top) - 2 * margin64).max(1));
    let rows = windows.len().div_ceil(columns).max(1);
    if options.style == GridStyle::Autofit {
        let mut points = Vec::with_capacity(windows.len());
        for (i, window) in windows.iter().enumerate() {
            let frame = frames.get(i).copied().unwrap_or_default();
            let (col, row) = (i % columns, i / columns);
            let (sl, sr) = slot_span(origin_x, usable_w, columns, gap, col);
            let (st, sb) = slot_span(origin_y, usable_h, rows, gap, row);
            let (h_left, h_right) = autofit_horizontal_insets(col, columns, frame, gap, margin);
            let v_inset = autofit_vertical_inset(row, rows, frame, gap, margin);
            let vis_w = clamp_i32(i64::from(window.width) - i64::from(h_left) - i64::from(h_right));
            let vis_h = clamp_i32(i64::from(window.height) - i64::from(v_inset));
            let vis_x = align_in_span(sl, sr, vis_w, options.align_x);
            let vis_y = align_in_span(st, sb, vis_h, options.align_y);
            points.push((
                clamp_i32(i64::from(vis_x) - i64::from(h_left)),
                vis_y.max(origin_y),
            ));
        }
        return Ok(points);
    }

    let mut points = vec![(0, 0); windows.len()];
    let mut y = i64::from(origin_y);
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
            y = prev_row_bottom - i64::from(shared_vertical_border(prev_row_border, next_top, gap))
                + i64::from(gap);
        }
        let y_i32 = clamp_i32(y);
        let mut row_bottom = y;
        let mut row_border = 0;

        if options.style == GridStyle::Columns {
            for i in start..end {
                let frame = frames.get(i).copied().unwrap_or_default();
                let window = &windows[i];
                let (sl, sr) = slot_span(origin_x, usable_w, columns, gap, i - start);
                let vis_w64 =
                    i64::from(window.width) - i64::from(frame.left) - i64::from(frame.right);
                let max_vis_x = clamp_i32(
                    (i64::from(work.right) - margin64 - vis_w64).max(i64::from(origin_x)),
                );
                let vis_x = align_in_span(sl, sr, clamp_i32(vis_w64), options.align_x)
                    .clamp(origin_x, max_vis_x);
                points[i] = (clamp_i32(i64::from(vis_x) - i64::from(frame.left)), y_i32);
            }
        } else {
            place_compact_row(
                work,
                usable_w,
                windows,
                frames,
                start,
                end,
                y_i32,
                gap,
                margin,
                options.align_x,
                &mut points,
            );
        }

        for (i, window) in windows.iter().enumerate().take(end).skip(start) {
            let frame = frames.get(i).copied().unwrap_or_default();
            let bottom = y + i64::from(window.height);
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

    let total_h = prev_row_bottom
        - i64::from(origin_y)
        - if margin == 0 {
            i64::from(prev_row_border)
        } else {
            0
        };
    let shift_y = match options.align_y {
        GridAlign::Start => 0,
        GridAlign::Center => ((i64::from(usable_h) - total_h) / 2).max(0),
        GridAlign::End => (i64::from(usable_h) - total_h).max(0),
    };
    if shift_y != 0 {
        for point in &mut points {
            point.1 = clamp_i32(i64::from(point.1) + shift_y);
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
    let mut cursor_x = i64::from(work.left) + i64::from(margin);
    let mut prev_right = 0;
    for i in start..end {
        let frame = frames.get(i).copied().unwrap_or_default();
        if i == start && margin == 0 {
            cursor_x -= i64::from(frame.left);
        } else if i > start {
            cursor_x -= i64::from(shared_border(prev_right, frame.left, gap));
        }
        points[i] = (clamp_i32(cursor_x), y);
        cursor_x += i64::from(windows[i].width) + i64::from(gap);
        prev_right = frame.right;
    }
    let first_frame = frames.get(start).copied().unwrap_or_default();
    let last_frame = frames.get(end - 1).copied().unwrap_or_default();
    let row_left = i64::from(points[start].0)
        + if margin == 0 {
            i64::from(first_frame.left)
        } else {
            0
        };
    let row_right = i64::from(points[end - 1].0) + i64::from(windows[end - 1].width)
        - if margin == 0 {
            i64::from(last_frame.right)
        } else {
            0
        };
    let row_span = row_right - row_left;
    let shift_x = match align_x {
        GridAlign::Start => 0,
        GridAlign::Center => ((i64::from(usable_w) - row_span) / 2).max(0),
        GridAlign::End => (i64::from(usable_w) - row_span).max(0),
    };
    if shift_x != 0 {
        for point in &mut points[start..end] {
            point.0 = clamp_i32(i64::from(point.0) + shift_x);
        }
    }
}
