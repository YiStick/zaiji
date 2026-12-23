// 保留原游戏图钉外框定位计算（pin_target/pin_position），仅供既有双源几何回归测试复用。
use super::resolve_caption_band;
use windows_sys::Win32::Foundation::RECT;

// 最大化或紧凑标题栏下允许图钉高度略高于按钮区的最小像素余量。
const MIN_PIN_HEIGHT_TOLERANCE_PX: i64 = 4;
// 图钉高度最多允许超出按钮高度的四分之一（与最小像素余量取较大值），拒绝明显异常的图钉。
const MAX_PIN_HEIGHT_EXCESS_DIVISOR: i64 = 4;

/// 单次图钉位置计算所需的同坐标系（物理屏幕像素）窗口与按钮边界快照。
pub(super) struct CaptionGeometry {
    /// 主窗口外框（GetWindowRect，含不可见缩放边框）。
    pub(super) outer: RECT,
    /// 主窗口可见边界（DWMWA_EXTENDED_FRAME_BOUNDS），为空表示未读取到可见外框。
    pub(super) visible: Option<RECT>,
    /// DWM 返回的相对外框左上角的标题栏按钮总区域（DWMWA_CAPTION_BUTTON_BOUNDS）。
    pub(super) buttons: Option<RECT>,
    /// 系统返回的最小化按钮物理屏幕矩形（WM_GETTITLEBARINFOEX rgrect[2]）。
    pub(super) minimize: Option<RECT>,
    /// 已核实图钉浮窗当前的物理屏幕矩形。
    pub(super) pin: RECT,
}

/// 图钉目标落位坐标及原生按钮最左边界（物理屏幕像素）。
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) struct PinTarget {
    /// 图钉目标左上角横坐标。
    pub(super) x: i32,
    /// 图钉目标左上角纵坐标。
    pub(super) y: i32,
    /// 原生标题栏按钮区最左边界，图钉右缘必须保持在其左侧。
    pub(super) button_left: i32,
}

/// 根据双源校准后的标题栏几何计算图钉目标落位与安全左边界；输入异常时返回 None。
pub(super) fn pin_target(geometry: &CaptionGeometry) -> Option<PinTarget> {
    let frame = geometry.visible.unwrap_or(geometry.outer);
    let pin_width = i64::from(geometry.pin.right) - i64::from(geometry.pin.left);
    let pin_height = i64::from(geometry.pin.bottom) - i64::from(geometry.pin.top);
    if pin_width <= 0 || pin_height <= 0 {
        return None;
    }
    let band = resolve_caption_band(
        &geometry.outer,
        geometry.visible.as_ref(),
        geometry.buttons.as_ref(),
        geometry.minimize.as_ref(),
    )?;
    let height = band.height();
    let max_pin_height =
        height + (height / MAX_PIN_HEIGHT_EXCESS_DIVISOR).max(MIN_PIN_HEIGHT_TOLERANCE_PX);
    if band.width < pin_width * 3 || height <= 0 || pin_height > max_pin_height {
        return None;
    }
    let gap = (pin_width / 5).max(1);
    let target_left = band.left - gap - pin_width;
    if target_left < i64::from(frame.left) + height * 2 {
        return None;
    }
    let target_top = (band.top + (height - pin_height) / 2).max(i64::from(frame.top));
    Some(PinTarget {
        x: i32::try_from(target_left).ok()?,
        y: i32::try_from(target_top).ok()?,
        button_left: i32::try_from(band.left).ok()?,
    })
}

/// 仅凭外框与 DWM 按钮范围计算图钉目标坐标，供既有回归夹具调用。
pub(super) fn pin_position(outer: &RECT, buttons: &RECT, pin: &RECT) -> Option<(i32, i32)> {
    pin_target(&CaptionGeometry {
        outer: *outer,
        visible: None,
        buttons: Some(*buttons),
        minimize: None,
        pin: *pin,
    })
    .map(|target| (target.x, target.y))
}
