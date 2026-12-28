// 整齐网格三模式契约与自适应尺寸计算，适配多显示器与多 DPI 边框。
use super::{
    FrameInsets, WORK_COORD_LIMIT, autofit_horizontal_insets, autofit_vertical_inset, clamp_i32,
    valid_size, valid_work_rect,
};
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

/// 将可用跨度按槽数与间距在 `i64` 域整数均分，返回第 index 槽的 `[start, end)`，无舍入像素丢失。
#[rustfmt::skip]
pub(super) fn slot_span(origin: i32, usable: i32, count: usize, gap: i32, index: usize) -> (i32, i32) {
    let n = i64::try_from(count.max(1)).unwrap_or(i64::MAX);
    let i = i64::try_from(index).unwrap_or(i64::MAX);
    let gap64 = i64::from(gap.max(0));
    let space = i64::from(usable).saturating_sub((n - 1).saturating_mul(gap64)).max(n);
    let base = i64::from(origin).saturating_add(i.saturating_mul(gap64));
    (clamp_i32(base.saturating_add(space.saturating_mul(i) / n)), clamp_i32(base.saturating_add(space.saturating_mul(i.saturating_add(1)) / n)))
}

/// 按对齐方向将长度为 `size` 的可见段在 `i64` 域放入 `[slot_left, slot_right)` 内。
pub(super) fn align_in_span(slot_left: i32, slot_right: i32, size: i32, align: GridAlign) -> i32 {
    let (sl, sr, sz) = (i64::from(slot_left), i64::from(slot_right), i64::from(size));
    let pos = match align {
        GridAlign::Start => sl,
        GridAlign::Center => sl + (sr - sl - sz) / 2,
        GridAlign::End => sr - sz,
    };
    clamp_i32(pos)
}

/// 自适应网格下根据目标显示器单元格与实时 DPI 装饰开销计算目标客户区宽高。
#[allow(clippy::too_many_arguments)]
#[rustfmt::skip]
pub fn autofit_client_size(
    work: RECT, count: usize, index: usize, columns: usize, gap: i32, margin: i32,
    extra_w: i32, extra_h: i32, frame: FrameInsets, keep_aspect: bool,
) -> Result<(i32, i32), String> {
    if !valid_work_rect(work) || gap < 0 || margin < 0 {
        return Err("目标显示器工作区尺寸或留白参数无效。".into());
    }
    let max_n = WORK_COORD_LIMIT as usize;
    if count == 0 || columns == 0 || index >= count || count > max_n || columns > max_n {
        return Err("自适应网格窗口数量或列数无效。".into());
    }
    let (rows, col, row, margin64) = (count.div_ceil(columns).max(1), index % columns, index / columns, i64::from(margin));
    let usable_w = clamp_i32((i64::from(work.right) - i64::from(work.left) - 2 * margin64).max(1));
    let usable_h = clamp_i32((i64::from(work.bottom) - i64::from(work.top) - 2 * margin64).max(1));
    let (sl, sr) = slot_span(clamp_i32(i64::from(work.left) + margin64), usable_w, columns, gap, col);
    let (st, sb) = slot_span(clamp_i32(i64::from(work.top) + margin64), usable_h, rows, gap, row);
    // 仅扣除可藏入屏外或合法共享的透明细边框，顶部保持在工作区内且行间至多共享 1 层透明细边框。
    let (h_left, h_right) = autofit_horizontal_insets(col, columns, frame, gap, margin);
    let v_inset = autofit_vertical_inset(row, rows, frame, gap, margin);
    let vis_extra_w = (i64::from(extra_w) - i64::from(h_left) - i64::from(h_right)).max(0);
    let vis_extra_h = (i64::from(extra_h) - i64::from(v_inset)).max(0);
    let avail_cw64 = i64::from(sr) - i64::from(sl) - vis_extra_w;
    let avail_ch64 = i64::from(sb) - i64::from(st) - vis_extra_h;
    if avail_cw64 < 320 || avail_ch64 < 200 {
        return Err("目标显示器单元格过小（不足 320 × 200），请减少同屏窗口数或调整列数。".into());
    }
    let (avail_cw, avail_ch) = (clamp_i32(avail_cw64), clamp_i32(avail_ch64));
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
#[rustfmt::skip]
mod zero_guard_tests {
    use super::*;
    use crate::multi_layout_math::WindowSize;

    #[test]
    fn guards_against_zero_columns_invalid_work_rects_and_extreme_coords() {
        let work = RECT { left: 0, top: 0, right: 1920, bottom: 1080 };
        assert!(autofit_client_size(work, 0, 0, 2, 0, 0, 0, 0, FrameInsets::default(), true).is_err());
        assert!(autofit_client_size(work, 2, 0, 0, 0, 0, 0, 0, FrameInsets::default(), true).is_err());
        assert!(grid_positions(work, &[], &[], 0, 0, 0, GridOptions::default()).unwrap().is_empty());
        let w = [WindowSize { id: "1".into(), width: 640, height: 480, x: 0, y: 0 }];
        assert!(grid_positions(work, &w, &[], 0, 0, 0, GridOptions::default()).is_err());
        assert!(grid_positions(work, &w, &[], 1, -1, 0, GridOptions::default()).is_err());
        assert!(grid_positions(work, &w, &[], 1, 0, -5, GridOptions::default()).is_err());

        for bad in [
            RECT { left: 1000, top: 0, right: 500, bottom: 1080 },
            RECT { left: 0, top: 500, right: 1920, bottom: 500 },
            RECT { left: i32::MIN, top: 0, right: i32::MAX, bottom: 1080 },
        ] {
            assert!(autofit_client_size(bad, 2, 0, 2, 0, 0, 0, 0, FrameInsets::default(), true).is_err());
            assert!(grid_positions(bad, &w, &[], 1, 0, 0, GridOptions::default()).is_err());
        }
        assert_eq!(align_in_span(i32::MIN + 10, i32::MAX - 10, -100, GridAlign::Center), 49);
        let huge_cols = (i64::MAX as usize) + 1;
        let _ = slot_span(0, 1920, huge_cols, 4, huge_cols);
        assert!(autofit_client_size(work, usize::MAX, 0, huge_cols, 0, 0, 0, 0, FrameInsets::default(), true).is_err());
        assert!(grid_positions(work, &w, &[], huge_cols, 0, 0, GridOptions { style: GridStyle::Columns, ..GridOptions::default() }).is_err());
    }
}
