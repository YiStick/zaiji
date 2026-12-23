// 只微调自定义布局的上下细边框接缝，保留用户保存的画面重叠和窗口尺寸。
use crate::multi_layout_math::{
    FrameInsets, WindowSize, inside, shared_border, shared_vertical_border,
};
use std::collections::HashSet;
use windows_sys::Win32::Foundation::RECT;

/// work 为物理工作区；windows、frames、active 分别为完整外框、细边框和运行项。
/// points 原地修正近邻接缝；修正会越界或无法收敛时保留原坐标，不拒绝重叠布局。
pub fn resolve(
    work: RECT,
    windows: &[WindowSize],
    frames: &[FrameInsets],
    active: &HashSet<String>,
    points: &mut [(i32, i32)],
) {
    for index in 0..windows.len() {
        if !active.contains(&windows[index].id) {
            continue;
        }
        // original_y 保存原始纵坐标，settled 标记接缝是否稳定；仅微调边框范围内的距离。
        let original_y = points[index].1;
        let mut settled = false;
        for _ in 0..=windows.len() {
            // changed 标记本轮接缝变化；previous 只引用此前已确定的窗口。
            let mut changed = false;
            for previous in 0..index {
                if !active.contains(&windows[previous].id) {
                    continue;
                }
                // a/b 为此前和当前窗口；af/bf 为细边框；ax/ay、bx/by 为本轮物理坐标。
                let (a, b) = (&windows[previous], &windows[index]);
                let (af, bf) = (
                    frames.get(previous).copied().unwrap_or_default(),
                    frames.get(index).copied().unwrap_or_default(),
                );
                let ((ax, ay), (bx, by)) = (points[previous], points[index]);
                // overlap_x/y 是实际交叠像素，horizontal/vertical 是允许共享的细边框。
                let overlap_x = (ax + a.width).min(bx + b.width) - ax.max(bx);
                let overlap_y = (ay + a.height).min(by + b.height) - ay.max(by);
                let horizontal = if bx >= ax {
                    shared_border(af.right, bf.left, 0)
                } else {
                    shared_border(bf.right, af.left, 0)
                };
                let vertical = if by >= ay {
                    shared_vertical_border(af.bottom, bf.top, 0)
                } else {
                    shared_vertical_border(bf.bottom, af.top, 0)
                };
                // 只处理上下边框间的小间隙；超出细边框的画面重叠是用户布局。
                if overlap_x > horizontal
                    && vertical > 0
                    && overlap_y >= -vertical
                    && overlap_y < vertical
                {
                    // point 只改变上下接缝，不改变横坐标或完整外框尺寸。
                    let point = (
                        bx,
                        if by >= ay {
                            ay + a.height - vertical
                        } else {
                            ay - b.height + vertical
                        },
                    );
                    if !inside(work, b, bf, point, 0) {
                        continue;
                    }
                    points[index] = point;
                    changed = true;
                }
            }
            if !changed {
                settled = true;
                break;
            }
        }
        if !settled {
            points[index].1 = original_y;
        }
    }
}
