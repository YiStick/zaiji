// 整齐网格三模式契约与自适应尺寸计算，适配多显示器与多 DPI 边框。
use super::{FrameInsets, autofit_horizontal_insets, autofit_vertical_inset, valid_size};
use windows_sys::Win32::Foundation::RECT;

pub use super::grid_place::grid_positions;

/// 整齐网格的三种子排布模式。
#[derive(Clone, Copy, Debug, PartialEq, Eq, Default)]
pub enum GridStyle {
    /// 窗口紧贴成组并按九向锚点停靠或集中（旧方案默认兼容行为）。
    #[default]
    Compact,
    /// 将工作区按列数平均分列，窗口保持用户设定尺寸落入各自列槽。
    Columns,
    /// 按列数与行数均分单元格，按目标显示器真实 DPI 装饰框自动适配窗口尺寸。
    Autofit,
}

/// 水平或垂直对齐方向。
#[derive(Clone, Copy, Debug, PartialEq, Eq, Default)]
pub enum GridAlign {
    #[default]
    Start,
    Center,
    End,
}

/// 整齐网格扩展选项；缺省与历史行为 100% 兼容。
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct GridOptions {
    pub style: GridStyle,
    pub align_x: GridAlign,
    pub align_y: GridAlign,
    pub keep_aspect: bool,
}

impl Default for GridOptions {
    fn default() -> Self {
        Self {
            style: GridStyle::Compact,
            align_x: GridAlign::Start,
            align_y: GridAlign::Start,
            keep_aspect: true,
        }
    }
}

impl GridOptions {
    /// 解析前端传入的可选协议字段；缺省回退旧版紧凑左上行为，非法枚举明确报错。
    pub fn parse(
        style: Option<&str>,
        align_x: Option<&str>,
        align_y: Option<&str>,
        keep_aspect: Option<bool>,
    ) -> Result<Self, String> {
        let style = match style {
            None | Some("compact") => GridStyle::Compact,
            Some("columns") => GridStyle::Columns,
            Some("autofit") => GridStyle::Autofit,
            Some(_) => return Err("未知的网格排布模式。".into()),
        };
        let parse_align = |raw: Option<&str>| match raw {
            None | Some("start") => Ok(GridAlign::Start),
            Some("center") => Ok(GridAlign::Center),
            Some("end") => Ok(GridAlign::End),
            Some(_) => Err("未知的网格对齐方式。".to_string()),
        };
        Ok(Self {
            style,
            align_x: parse_align(align_x)?,
            align_y: parse_align(align_y)?,
            keep_aspect: keep_aspect.unwrap_or(true),
        })
    }
}

/// 将可用跨度按槽数与间距整数均分，返回第 index 槽的 `[start, end)`，无舍入像素丢失。
pub(super) fn slot_span(
    origin: i32,
    usable: i32,
    count: usize,
    gap: i32,
    index: usize,
) -> (i32, i32) {
    let n = count.max(1) as i64;
    let i = index as i64;
    let total_gap = (n - 1) * gap as i64;
    let space = (usable as i64 - total_gap).max(n);
    let left = origin as i64 + i * gap as i64 + (space * i) / n;
    let right = origin as i64 + i * gap as i64 + (space * (i + 1)) / n;
    (left as i32, right as i32)
}

/// 按对齐方向将长度为 `size` 的可见段放入 `[slot_left, slot_right)` 内。
pub(super) fn align_in_span(slot_left: i32, slot_right: i32, size: i32, align: GridAlign) -> i32 {
    let span = slot_right - slot_left;
    match align {
        GridAlign::Start => slot_left,
        GridAlign::Center => slot_left + (span - size) / 2,
        GridAlign::End => slot_right - size,
    }
}

/// 自适应网格下根据目标显示器单元格与实时 DPI 装饰开销计算目标客户区宽高。
#[allow(clippy::too_many_arguments)]
pub fn autofit_client_size(
    work: RECT,
    count: usize,
    index: usize,
    columns: usize,
    gap: i32,
    margin: i32,
    extra_w: i32,
    extra_h: i32,
    frame: FrameInsets,
    keep_aspect: bool,
) -> Result<(i32, i32), String> {
    if count == 0 || columns == 0 || index >= count {
        return Err("自适应网格窗口数量或列数无效。".into());
    }
    let rows = count.div_ceil(columns).max(1);
    let col = index % columns;
    let row = index / columns;
    let usable_w = (work.right - work.left - 2 * margin).max(1);
    let usable_h = (work.bottom - work.top - 2 * margin).max(1);
    let (sl, sr) = slot_span(work.left + margin, usable_w, columns, gap, col);
    let (st, sb) = slot_span(work.top + margin, usable_h, rows, gap, row);
    // 仅扣除可藏入屏外或合法共享的透明细边框，顶部保持在工作区内且行间至多共享 1 层透明细边框。
    let (h_left, h_right) = autofit_horizontal_insets(col, columns, frame, gap, margin);
    let v_inset = autofit_vertical_inset(row, rows, frame, gap, margin);
    let vis_extra_w = (extra_w - h_left - h_right).max(0);
    let vis_extra_h = (extra_h - v_inset).max(0);
    let avail_cw = (sr - sl) - vis_extra_w;
    let avail_ch = (sb - st) - vis_extra_h;
    if avail_cw < 320 || avail_ch < 200 {
        return Err("目标显示器单元格过小（不足 320 × 200），请减少同屏窗口数或调整列数。".into());
    }
    let (cw, ch) = if keep_aspect {
        if avail_cw as i64 * 9 <= avail_ch as i64 * 16 {
            let h = (((avail_cw as i64 * 9) + 8) / 16) as i32;
            (avail_cw, h.clamp(200, avail_ch))
        } else {
            let w = (((avail_ch as i64 * 16) + 4) / 9) as i32;
            (w.clamp(320, avail_cw), avail_ch)
        }
    } else {
        (avail_cw, avail_ch)
    };
    if !valid_size(cw, ch) {
        return Err("自适应计算尺寸超出允许范围，请调整列数或留白。".into());
    }
    Ok((cw, ch))
}

#[cfg(test)]
#[path = "multi_layout_grid_tests.rs"]
mod tests;

#[cfg(test)]
mod zero_guard_tests {
    use super::*;
    use crate::multi_layout_math::WindowSize;

    #[test]
    fn guards_against_zero_columns_and_empty_windows() {
        let work = RECT {
            left: 0,
            top: 0,
            right: 1920,
            bottom: 1080,
        };
        assert!(
            autofit_client_size(work, 0, 0, 2, 0, 0, 0, 0, FrameInsets::default(), true).is_err()
        );
        assert!(
            autofit_client_size(work, 2, 0, 0, 0, 0, 0, 0, FrameInsets::default(), true).is_err()
        );
        assert!(
            grid_positions(work, &[], &[], 0, 0, 0, GridOptions::default())
                .unwrap()
                .is_empty()
        );
        let w = [WindowSize {
            id: "1".into(),
            width: 640,
            height: 480,
            x: 0,
            y: 0,
        }];
        assert!(grid_positions(work, &w, &[], 0, 0, 0, GridOptions::default()).is_err());
    }
}
