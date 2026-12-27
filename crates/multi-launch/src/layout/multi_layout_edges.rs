// 对称贴齐左右客户区边缘；相邻透明边框完整重叠，不用接缝补偿画面尺寸。
use crate::multi_layout_math::{FrameInsets, WindowSize};
use std::collections::HashSet;
use windows_sys::Win32::Foundation::RECT;

// 贴边采用内容边界；负横坐标最多等于左细边框，全程在 i64 域计算差值杜绝极端坐标算术溢出。
pub fn snap_x(work: RECT, width: i32, frame: FrameInsets, x: i32) -> i32 {
    if (i64::from(x) - i64::from(work.left)).abs() <= i64::from(frame.left) {
        work.left.saturating_sub(frame.left)
    } else if (i64::from(x) + i64::from(width) - i64::from(frame.right) - i64::from(work.right))
        .abs()
        <= i64::from(frame.right)
    {
        work.right.saturating_sub(width).saturating_add(frame.right)
    } else {
        x
    }
}

// 仅将纵向实际相邻、横向接缝位于细边框范围内的窗口视为同一排（i64 防溢出）。
fn neighbors(
    a: usize,
    b: usize,
    windows: &[WindowSize],
    frames: &[FrameInsets],
    points: &[(i32, i32)],
) -> bool {
    let ((ax, ay), (bx, by)) = (
        (i64::from(points[a].0), i64::from(points[a].1)),
        (i64::from(points[b].0), i64::from(points[b].1)),
    );
    let (aw, ah) = (i64::from(windows[a].width), i64::from(windows[a].height));
    let (bw, bh) = (i64::from(windows[b].width), i64::from(windows[b].height));
    let overlap_y = (ay + ah).min(by + bh) - ay.max(by);
    let (af, bf) = (frames[a], frames[b]);
    let max_v_border = i64::from(af.top.max(af.bottom).max(bf.top).max(bf.bottom));
    if overlap_y <= max_v_border {
        return false;
    }
    // 错落或正在拖动的窗口不串联合并到上下两排，只合并顶部或底部对齐的邻窗。
    if (ay - by).abs() > i64::from(af.top.max(bf.top))
        && (ay + ah - by - bh).abs() > i64::from(af.bottom.max(bf.bottom))
    {
        return false;
    }
    let (gap, borders) = if ax <= bx {
        (bx - ax - aw, i64::from(af.right) + i64::from(bf.left))
    } else {
        (ax - bx - bw, i64::from(bf.right) + i64::from(af.left))
    };
    gap.abs() <= borders * 2
}

// 只找出被拖窗口实际加入的接缝连通排，其他行和远处窗口不能随之移动。
pub fn connected_row(
    target: usize,
    windows: &[WindowSize],
    frames: &[FrameInsets],
    points: &[(i32, i32)],
) -> Vec<usize> {
    let mut group = vec![target];
    let mut cursor = 0;
    while cursor < group.len() {
        for candidate in 0..windows.len() {
            if !group.contains(&candidate)
                && neighbors(group[cursor], candidate, windows, frames, points)
            {
                group.push(candidate);
            }
        }
        cursor += 1;
    }
    group
}

// 同排双方完整边框重叠，尺寸不足以铺满屏幕时保留实际尺寸，不拉开接缝凑宽度。
fn fit_row(
    work: RECT,
    group: &[usize],
    windows: &[WindowSize],
    frames: &[FrameInsets],
    points: &mut [(i32, i32)],
) -> Result<(), String> {
    // 重叠窗口可能经同一个邻窗连成分支；不能把叠放项当成额外一列挤开或判为超宽。
    if group.windows(2).any(|pair| {
        let (a, b) = (pair[0], pair[1]);
        let borders = i64::from(frames[a].right) + i64::from(frames[b].left);
        i64::from(points[a].0) + i64::from(windows[a].width) - i64::from(points[b].0) > borders * 2
    }) {
        return Ok(());
    }
    let (Some(&first), Some(&last)) = (group.first(), group.last()) else {
        return Ok(());
    };
    let left = i64::from(work.left) - i64::from(frames[first].left);
    let right =
        i64::from(work.right) - i64::from(windows[last].width) + i64::from(frames[last].right);
    let touches_left =
        (i64::from(points[first].0) - i64::from(work.left)).abs() <= i64::from(frames[first].left);
    let touches_right = (i64::from(points[last].0) + i64::from(windows[last].width)
        - i64::from(frames[last].right)
        - i64::from(work.right))
    .abs()
        <= i64::from(frames[last].right);
    let widths: i64 = group
        .iter()
        .map(|&index| i64::from(windows[index].width))
        .sum();
    let overlaps: Vec<i64> = group
        .windows(2)
        .map(|pair| i64::from(frames[pair[0]].right) + i64::from(frames[pair[1]].left))
        .collect();
    let span = widths - overlaps.iter().sum::<i64>();
    let work_limit = i64::from(work.right) - i64::from(work.left)
        + i64::from(frames[first].left)
        + i64::from(frames[last].right);
    if touches_left && touches_right && span > work_limit {
        // 自定义模式若已存在超过双边细边框的人为轻微重叠，保留原坐标不误报超宽。
        let slight_overlap = group.windows(2).any(|pair| {
            let (a, b) = (pair[0], pair[1]);
            i64::from(points[a].0) + i64::from(windows[a].width) - i64::from(points[b].0)
                > i64::from(frames[a].right) + i64::from(frames[b].left)
        });
        if slight_overlap {
            return Ok(());
        }
        return Err("游戏画面总宽度超出工作区，请调整尺寸或排列。".into());
    }
    // 左侧贴边优先；只贴右边时从右边反算，其他同排沿原左端靠紧。
    let mut x = if touches_left {
        left
    } else if touches_right {
        right + i64::from(windows[last].width) - span
    } else {
        i64::from(points[first].0)
    };
    for (offset, &index) in group.iter().enumerate() {
        points[index].0 = x.clamp(i64::from(i32::MIN), i64::from(i32::MAX)) as i32;
        if let Some(&overlap) = overlaps.get(offset) {
            x += i64::from(windows[index].width) - overlap;
        }
    }
    Ok(())
}

// 根据实测边框找出各排，只处理指定集合内的窗口（拖动收尾时仅含同排运行窗）。
pub fn fit(
    work: RECT,
    windows: &[WindowSize],
    frames: &[FrameInsets],
    active: &HashSet<String>,
    points: &mut [(i32, i32)],
) -> Result<(), String> {
    fit_planned(work, windows, frames, active, active, points)
}

/// 按全部计划窗口对齐同排接缝，使未启动窗口作为锚点与前端预览一致；
/// 仅当整排均为 required_active 运行窗口时才因超宽报错，避免未启动窗口阻断当前排列。
pub fn fit_planned(
    work: RECT,
    windows: &[WindowSize],
    frames: &[FrameInsets],
    planned: &HashSet<String>,
    required_active: &HashSet<String>,
    points: &mut [(i32, i32)],
) -> Result<(), String> {
    let frames: Vec<_> = (0..windows.len())
        .map(|index| frames.get(index).copied().unwrap_or_default())
        .collect();
    let mut pending: Vec<_> = (0..windows.len())
        .filter(|&index| planned.contains(&windows[index].id))
        .collect();
    while !pending.is_empty() {
        let mut group = vec![pending.remove(0)];
        let mut cursor = 0;
        while cursor < group.len() {
            let mut candidate = 0;
            while candidate < pending.len() {
                if neighbors(group[cursor], pending[candidate], windows, &frames, points) {
                    group.push(pending.remove(candidate));
                } else {
                    candidate += 1;
                }
            }
            cursor += 1;
        }
        group.sort_by_key(|&index| points[index].0);
        if let Err(error) = fit_row(work, &group, windows, &frames, points)
            && group
                .iter()
                .all(|&index| required_active.contains(&windows[index].id))
        {
            return Err(error);
        }
    }
    Ok(())
}

#[cfg(test)]
#[path = "multi_layout_edges_tests.rs"]
mod tests;
