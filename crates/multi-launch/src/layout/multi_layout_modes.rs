// 网格、错落折列与自定义小屏钳制的纯坐标计算，供排列数学模块复用并保持单文件精简。
use super::{FrameInsets, WindowSize, shared_border, shared_vertical_border};
use windows_sys::Win32::Foundation::RECT;

/// 网格排列游标：按列换行，同行等高取较小底边防止下排侵入前窗客户区。
pub struct GridCursor {
    // 当前游标坐标、本行最底边界、本行等高窗口的最小底边与前一窗右边框。
    x: i32,
    y: i32,
    row_bottom: i32,
    row_border: i32,
    previous_right: i32,
}

impl GridCursor {
    /// work 为目标工作区，margin 为网格外留白；返回位于工作区左上留白处的游标。
    pub fn new(work: RECT, margin: i32) -> Self {
        Self {
            x: work.left + margin,
            y: work.top + margin,
            row_bottom: work.top + margin,
            row_border: 0,
            previous_right: 0,
        }
    }

    /// 计算网格模式下第 index 个窗口的物理坐标，并推进本行高度与底边记录。
    #[allow(clippy::too_many_arguments)]
    pub fn next(
        &mut self,
        index: usize,
        work: RECT,
        window: &WindowSize,
        frame: FrameInsets,
        frames: &[FrameInsets],
        columns: usize,
        gap: i32,
        margin: i32,
    ) -> (i32, i32) {
        if index > 0 && index.is_multiple_of(columns) {
            let next_top = frames
                .iter()
                .skip(index)
                .take(columns)
                .map(|item| item.top)
                .min()
                .unwrap_or(0);
            self.y = self.row_bottom - shared_vertical_border(self.row_border, next_top, gap) + gap;
            self.x = work.left + margin;
            self.row_bottom = self.y;
            self.row_border = 0;
        } else if !index.is_multiple_of(columns) {
            self.x -= shared_border(self.previous_right, frame.left, gap);
        }
        if index.is_multiple_of(columns) && margin == 0 {
            self.x -= frame.left;
        }
        let point = (self.x, self.y);
        self.x = point.0 + window.width + gap;
        self.previous_right = frame.right;
        let bottom = point.1 + window.height;
        if bottom > self.row_bottom {
            self.row_bottom = bottom;
            self.row_border = frame.bottom;
        } else if bottom == self.row_bottom {
            // 同行等高取较小底边，防止下一行上移侵入较窄边框窗口的客户区。
            self.row_border = self.row_border.min(frame.bottom);
        }
        point
    }
}

/// 错落排列游标：记录当前折列起点与列内序号。
#[derive(Default)]
pub struct CascadeCursor {
    // col_x 为当前错落列起点横坐标，step_in_col 为当前列已放置窗口数。
    col_x: i32,
    step_in_col: i32,
}

impl CascadeCursor {
    /// 创建初始游标；首窗放置时再结合目标工作区和左边框确定首列起点。
    pub fn new() -> Self {
        Self {
            col_x: 0,
            step_in_col: 0,
        }
    }

    /// 计算错落模式下一个窗口的物理坐标；零留白首窗左贴边，触底或触右自动折列或回绕首列。
    pub fn next(
        &mut self,
        index: usize,
        work: RECT,
        window: &WindowSize,
        frame: FrameInsets,
        gap: i32,
        margin: i32,
    ) -> (i32, i32) {
        let step = 32 + gap;
        let origin_x = work.left + margin - if margin == 0 { frame.left } else { 0 };
        let top_start = work.top + margin;
        let max_right = work.right - margin + if margin == 0 { frame.right } else { 0 };
        let max_bottom = work.bottom - margin + if margin == 0 { frame.bottom } else { 0 };
        if index == 0 {
            self.col_x = origin_x;
            self.step_in_col = 0;
        }
        let mut cx = self.col_x + self.step_in_col * step;
        let mut cy = top_start + self.step_in_col * step;
        if self.step_in_col > 0
            && (cy + window.height > max_bottom || cx + window.width > max_right)
        {
            self.col_x = if cx + window.width <= max_right && cy + window.height > max_bottom {
                cx
            } else {
                origin_x
            };
            self.step_in_col = 0;
            cx = self.col_x;
            cy = top_start;
        }
        self.step_in_col += 1;
        (cx, cy)
    }
}

/// 计算自定义模式坐标：在 i64 域内对超小屏钳制右下限（保留负越界由边界校验拦截），多窗同点钳制碰撞时向内阶梯错开。
pub fn custom_point(
    work: RECT,
    window: &WindowSize,
    frame: FrameInsets,
    placed: &[(i32, i32)],
) -> (i32, i32) {
    let min_x = work.left.saturating_sub(frame.left);
    let min_y = work.top;
    let max_x = min_x.max(
        work.right
            .saturating_sub(window.width)
            .saturating_add(frame.right),
    );
    let max_y = min_y.max(
        work.bottom
            .saturating_sub(window.height)
            .saturating_add(frame.bottom),
    );
    let raw_x = i64::from(work.left) + i64::from(window.x);
    let raw_y = i64::from(work.top) + i64::from(window.y);
    let (max_x64, max_y64) = (i64::from(max_x), i64::from(max_y));
    let (clamped_x, clamped_y) = (raw_x > max_x64, raw_y > max_y64);
    let clamp_i32 = |v: i64| v.clamp(i64::from(i32::MIN), i64::from(i32::MAX)) as i32;
    let (mut px, mut py) = (clamp_i32(raw_x.min(max_x64)), clamp_i32(raw_y.min(max_y64)));
    if clamped_x || clamped_y {
        // 仅在被小屏钳制且与前窗完全同点时按 32px 向工作区原点微移，避免全部堆叠在右下角。
        while placed.contains(&(px, py)) {
            let next_x = if clamped_x && px > min_x {
                px.saturating_sub(32).max(min_x)
            } else {
                px
            };
            let next_y = if clamped_y && py > min_y {
                py.saturating_sub(32).max(min_y)
            } else {
                py
            };
            let (nx, ny) = if (next_x, next_y) == (px, py) {
                (
                    px.saturating_sub(32).max(min_x),
                    py.saturating_sub(32).max(min_y),
                )
            } else {
                (next_x, next_y)
            };
            if (nx, ny) == (px, py) {
                break;
            }
            (px, py) = (nx, ny);
        }
    }
    (px, py)
}

#[cfg(test)]
#[path = "multi_layout_modes_tests.rs"]
mod tests;
