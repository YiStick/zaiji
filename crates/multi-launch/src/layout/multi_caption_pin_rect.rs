// 计算自绘标题栏图钉浮层（ZaijiCaptionPin）的精确物理屏幕矩形，零间隙紧贴最小化按钮左侧。
use crate::multi_caption_layout::resolve_caption_band;
use windows_sys::Win32::Foundation::RECT;

/// 计算紧贴原生最小化按钮左侧的自绘按钮物理矩形；标题栏几何无效或空间不足时返回 None。
pub(crate) fn overlay_rect(
    // 主窗口外框（GetWindowRect）。
    outer: &RECT,
    // 主窗口可见边界（DWMWA_EXTENDED_FRAME_BOUNDS），为空时退回 outer。
    visible: Option<&RECT>,
    // DWM 标题栏按钮总区域（相对 outer 左上角）。
    buttons: Option<&RECT>,
    // 系统返回的最小化按钮物理屏幕矩形（WM_GETTITLEBARINFOEX）。
    minimize: Option<&RECT>,
) -> Option<RECT> {
    // frame 为左右边界与最大化顶边钳制所依据的可见外框。
    let frame = visible.copied().unwrap_or(*outer);
    // band 为双源校准后的原生按钮带。
    let band = resolve_caption_band(outer, visible, buttons, minimize)?;
    // height 为可见按钮带高度，最大化态下 band.top 已裁切到可见顶边。
    let top = band.top.max(i64::from(frame.top));
    let bottom = band.bottom;
    let height = bottom - top;
    if height <= 0 {
        return None;
    }
    // width 优先复用系统最小化按钮实测宽度，异常或缺失时按三按钮均分宽度兜底。
    let fallback_width = (band.width / 3).max(1);
    let width = band
        .minimize_width
        .filter(|&w| w > 0 && w <= band.width / 2)
        .unwrap_or(fallback_width);
    // 零间隙紧贴原生最小化按钮左缘，并与窗口左缘保留至少两倍按钮高度的图标/标题安全区。
    let left = band.left - width;
    if left < i64::from(frame.left) + height * 2 {
        return None;
    }
    Some(RECT {
        left: i32::try_from(left).ok()?,
        top: i32::try_from(top).ok()?,
        right: i32::try_from(band.left).ok()?,
        bottom: i32::try_from(bottom).ok()?,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    /// 构造测试矩形；left、top 为左上角，width、height 为宽高。
    fn rect(left: i32, top: i32, width: i32, height: i32) -> RECT {
        RECT {
            left,
            top,
            right: left + width,
            bottom: top + height,
        }
    }

    #[test]
    fn places_overlay_flush_left_matching_minimize_width() {
        // outer、visible、dwm、minimize 模拟 Win10 125% 缩放下标准标题栏。
        let outer = rect(-8, 0, 1616, 945);
        let visible = rect(0, 1, 1600, 937);
        let dwm = rect(1461, 0, 147, 30);
        let minimize = rect(1425, 1, 58, 37);
        let result = overlay_rect(&outer, Some(&visible), Some(&dwm), Some(&minimize)).unwrap();
        // 右缘必须零间隙贴合 minimize.left，宽度与最小化一致（58px），高度匹配 37px。
        assert_eq!(result.right, minimize.left);
        assert_eq!(result.right - result.left, 58);
        assert_eq!(result.top, 1);
        assert_eq!(result.bottom - result.top, 37);
    }

    #[test]
    fn falls_back_to_one_third_band_width_when_minimize_rect_unavailable() {
        // 仅提供 DWM 按钮带（219px 宽，44px 高）时，按三分之一宽度 73px 零间隙贴左。
        let outer = rect(0, 0, 1300, 780);
        let visible = rect(10, 0, 1280, 770);
        let dwm = rect(1071, 0, 219, 44);
        let result = overlay_rect(&outer, Some(&visible), Some(&dwm), None).unwrap();
        assert_eq!(result.right, 1071);
        assert_eq!(result.right - result.left, 73);
        assert_eq!((result.top, result.bottom), (0, 44));
    }

    #[test]
    fn clamps_top_to_visible_frame_when_maximized() {
        // 模拟 150% 最大化态（outer.top = -11，visible.top = 0），顶边不得裁切出屏。
        let outer = rect(-11, -11, 3862, 2110);
        let visible = rect(0, 0, 3840, 2088);
        let dwm = rect(3630, 0, 220, 44);
        let minimize = rect(3627, 0, 71, 33);
        let result = overlay_rect(&outer, Some(&visible), Some(&dwm), Some(&minimize)).unwrap();
        // 双源校准取更靠左的按钮边界 min(3619, 3627) = 3619，确保同时避开 DWM 与最小化热区。
        assert_eq!(result.right, 3619);
        assert!(result.right <= minimize.left);
        assert_eq!(result.right - result.left, 71);
        assert_eq!(result.top, 0);
        assert_eq!(result.bottom, 33);
    }

    #[test]
    fn rejects_window_too_narrow_for_extra_caption_button() {
        // 极窄窗口没有足够标题栏空间时拒绝生成浮层，防止遮挡左上角系统图标。
        let outer = rect(0, 0, 240, 200);
        let buttons = rect(90, 0, 144, 32);
        assert!(overlay_rect(&outer, None, Some(&buttons), None).is_none());
    }
}
