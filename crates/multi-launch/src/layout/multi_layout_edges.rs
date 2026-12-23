// 对称贴齐左右客户区边缘；相邻透明边框完整重叠，不用接缝补偿画面尺寸。
use crate::multi_layout_math::{FrameInsets, WindowSize};
use std::collections::HashSet;
use windows_sys::Win32::Foundation::RECT;

// 贴边采用内容边界；负横坐标最多等于左细边框，标题栏纵坐标保持原样。
pub fn snap_x(work: RECT, width: i32, frame: FrameInsets, x: i32) -> i32 {
    if (x - work.left).abs() <= frame.left {
        work.left - frame.left
    } else if (x + width - frame.right - work.right).abs() <= frame.right {
        work.right - width + frame.right
    } else {
        x
    }
}

// 仅将纵向实际相邻、横向接缝位于细边框范围内的窗口视为同一排。
fn neighbors(
    a: usize,
    b: usize,
    windows: &[WindowSize],
    frames: &[FrameInsets],
    points: &[(i32, i32)],
) -> bool {
    let ((ax, ay), (bx, by)) = (points[a], points[b]);
    let overlap_y = (ay + windows[a].height).min(by + windows[b].height) - ay.max(by);
    let (af, bf) = (frames[a], frames[b]);
    if overlap_y <= af.top.max(af.bottom).max(bf.top).max(bf.bottom) {
        return false;
    }
    // 错落或正在拖动的窗口不串联合并到上下两排，只合并顶部或底部对齐的邻窗。
    if (ay - by).abs() > af.top.max(bf.top)
        && (ay + windows[a].height - by - windows[b].height).abs() > af.bottom.max(bf.bottom)
    {
        return false;
    }
    let (gap, borders) = if ax <= bx {
        (bx - ax - windows[a].width, af.right + bf.left)
    } else {
        (ax - bx - windows[b].width, bf.right + af.left)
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
        // a/b 为横向排序后的相邻下标；borders 只计算双方细边框。
        let (a, b) = (pair[0], pair[1]);
        let borders = frames[a].right + frames[b].left;
        points[a].0 + windows[a].width - points[b].0 > borders * 2
    }) {
        return Ok(());
    }
    let (first, last) = (*group.first().unwrap(), *group.last().unwrap());
    let left = work.left - frames[first].left;
    let right = work.right - windows[last].width + frames[last].right;
    let touches_left = (points[first].0 - work.left).abs() <= frames[first].left;
    let touches_right = (points[last].0 + windows[last].width - frames[last].right - work.right)
        .abs()
        <= frames[last].right;
    let widths: i32 = group.iter().map(|&index| windows[index].width).sum();
    let overlaps: Vec<_> = group
        .windows(2)
        .map(|pair| frames[pair[0]].right + frames[pair[1]].left)
        .collect();
    let span = widths - overlaps.iter().sum::<i32>();
    if touches_left
        && touches_right
        && span > work.right - work.left + frames[first].left + frames[last].right
    {
        // 自定义模式若已存在超过双边细边框的人为轻微重叠，保留原坐标不误报超宽。
        let slight_overlap = group.windows(2).any(|pair| {
            let (a, b) = (pair[0], pair[1]);
            points[a].0 + windows[a].width - points[b].0 > frames[a].right + frames[b].left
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
        right + windows[last].width - span
    } else {
        points[first].0
    };
    for (offset, &index) in group.iter().enumerate() {
        points[index].0 = x;
        if let Some(&overlap) = overlaps.get(offset) {
            x += windows[index].width - overlap;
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
