// 结合系统最小化按钮矩形与 DWM 标题栏按钮范围，计算双源校准后的原生标题栏按钮带。
use windows_sys::Win32::Foundation::RECT;

// DWM 按钮右缘与可见窗口右缘允许的最大像素偏差，超过则判定为跨 DPI 坐标漂移。
const DWM_RIGHT_ALIGN_TOLERANCE_PX: i64 = 4;
// 系统最小化按钮高度与 DWM 可见高度差值超过该像素阈值时，优先采用系统按钮纵区。
const TBIEX_HEIGHT_PREFERENCE_DIFF_PX: i64 = 2;

/// 经过边界校验的标题栏原生按钮带（物理屏幕像素）。
pub(crate) struct CaptionBand {
    /// 原生按钮组最左边界。
    pub(crate) left: i64,
    /// 可见按钮带顶边（最大化态已裁切至可见顶边）。
    pub(crate) top: i64,
    /// 可见按钮带底边。
    pub(crate) bottom: i64,
    /// 三个原生按钮的总宽度。
    pub(crate) width: i64,
    /// 系统返回的单个最小化按钮宽度（仅当 WM_GETTITLEBARINFOEX 有效时存在）。
    pub(crate) minimize_width: Option<i64>,
}

impl CaptionBand {
    /// 返回按钮带在可见区域内的有效高度（像素）。
    #[cfg(test)]
    pub(crate) fn height(&self) -> i64 {
        self.bottom - self.top
    }
}

/// 校验并将 DWM 相对按钮范围换算为物理屏幕按钮带，同时标记右缘是否贴合可见窗口。
fn dwm_band(outer: &RECT, visible: Option<&RECT>, buttons: &RECT) -> Option<(CaptionBand, bool)> {
    // width、raw_height 是 DWM 原始按钮宽高；outer_width、outer_height 用于排除越界矩形。
    let width = i64::from(buttons.right) - i64::from(buttons.left);
    let raw_height = i64::from(buttons.bottom) - i64::from(buttons.top);
    let outer_width = i64::from(outer.right) - i64::from(outer.left);
    let outer_height = i64::from(outer.bottom) - i64::from(outer.top);
    if width <= 0
        || raw_height <= 0
        || buttons.left < 0
        || buttons.top < 0
        || i64::from(buttons.right) > outer_width
        || i64::from(buttons.bottom) > outer_height / 2
    {
        return None;
    }
    let raw_left = i64::from(outer.left) + i64::from(buttons.left);
    let raw_right = i64::from(outer.left) + i64::from(buttons.right);
    // 可见外框存在时校核右缘贴合度；最大化时可见顶边高于外框顶边，纵区同步裁切到可见顶边。
    let (vis_top, left, right_aligned) = if let Some(ext) = visible {
        let aligned = (raw_right - i64::from(ext.right)).abs() <= DWM_RIGHT_ALIGN_TOLERANCE_PX;
        let anchored_left = if aligned {
            raw_left
        } else {
            i64::from(ext.right) - width
        };
        (i64::from(ext.top), anchored_left, aligned)
    } else {
        (i64::from(outer.top), raw_left, true)
    };
    let top = (i64::from(outer.top) + i64::from(buttons.top)).max(vis_top);
    let bottom = i64::from(outer.top) + i64::from(buttons.bottom);
    if bottom <= top {
        return None;
    }
    Some((
        CaptionBand {
            left,
            top,
            bottom,
            width,
            minimize_width: None,
        },
        right_aligned,
    ))
}

/// 校验 WM_GETTITLEBARINFOEX 返回的最小化按钮屏幕矩形，并推导三按钮整体水平宽度。
fn minimize_band(visible: &RECT, minimize: &RECT) -> Option<CaptionBand> {
    let min_width = i64::from(minimize.right) - i64::from(minimize.left);
    let min_height = i64::from(minimize.bottom) - i64::from(minimize.top);
    let vis_width = i64::from(visible.right) - i64::from(visible.left);
    let vis_height = i64::from(visible.bottom) - i64::from(visible.top);
    if min_width <= 0 || min_height <= 0 || vis_width <= 0 || vis_height <= 0 {
        return None;
    }
    if i64::from(minimize.left) < i64::from(visible.left)
        || i64::from(minimize.right) > i64::from(visible.right) + DWM_RIGHT_ALIGN_TOLERANCE_PX
        || i64::from(minimize.top) < i64::from(visible.top) - DWM_RIGHT_ALIGN_TOLERANCE_PX
        || i64::from(minimize.bottom) > i64::from(visible.top) + vis_height / 2
    {
        return None;
    }
    let span_width = i64::from(visible.right) - i64::from(minimize.left);
    if span_width < min_width * 2 || span_width > vis_width {
        return None;
    }
    let top = i64::from(minimize.top).max(i64::from(visible.top));
    let bottom = i64::from(minimize.bottom);
    if bottom <= top {
        return None;
    }
    Some(CaptionBand {
        left: i64::from(minimize.left),
        top,
        bottom,
        width: span_width,
        minimize_width: Some(min_width),
    })
}

/// 合并 DWM 与系统最小化矩形双源测量，确保不侵入最小化热区且兼容跨 DPI 与最大化态。
fn resolve_band(
    dwm: Option<(CaptionBand, bool)>,
    minimize: Option<CaptionBand>,
) -> Option<CaptionBand> {
    match (dwm, minimize) {
        (Some((dwm, true)), Some(min)) => {
            // 双源均贴合时取更靠左边界，避免 Win10/125% 下 DWM 偏窄导致侵入最小化按钮。
            let (min_h, dwm_h) = (min.bottom - min.top, dwm.bottom - dwm.top);
            let (top, bottom) = if (min_h - dwm_h).abs() > TBIEX_HEIGHT_PREFERENCE_DIFF_PX {
                (min.top, min.bottom)
            } else {
                (dwm.top, dwm.bottom)
            };
            Some(CaptionBand {
                left: dwm.left.min(min.left),
                top,
                bottom,
                width: dwm.width.max(min.width),
                minimize_width: min.minimize_width,
            })
        }
        // DWM 存在跨 DPI 漂移时直接采用系统物理最小化矩形，避免叠加错误偏移。
        (Some((_, false)), Some(min)) | (None, Some(min)) => Some(min),
        (Some((dwm, _)), None) => Some(dwm),
        (None, None) => None,
    }
}

/// 联合校核外框、可见边界、DWM 按钮范围与系统最小化矩形，返回校准后的原生按钮带。
pub(crate) fn resolve_caption_band(
    outer: &RECT,
    visible: Option<&RECT>,
    buttons: Option<&RECT>,
    minimize: Option<&RECT>,
) -> Option<CaptionBand> {
    // frame 为校验最小化边界的参考可见外框，缺失 DWM 可见外框时退回窗口外框。
    let frame = visible.copied().unwrap_or(*outer);
    let dwm = buttons.and_then(|rect| dwm_band(outer, visible, rect));
    let min = minimize.and_then(|rect| minimize_band(&frame, rect));
    resolve_band(dwm, min)
}

#[cfg(test)]
#[path = "multi_caption_layout_legacy.rs"]
mod legacy;

#[cfg(test)]
use legacy::{CaptionGeometry, pin_position, pin_target};

#[cfg(test)]
#[path = "multi_caption_layout_tests.rs"]
mod tests;
