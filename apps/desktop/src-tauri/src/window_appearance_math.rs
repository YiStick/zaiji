//! 主窗口几何尺寸兜底钳制、多屏断屏防丢失校正与十六进制颜色解析纯计算模块。

/// 主窗口允许缩小的最小逻辑宽度（对齐全仓 960px 响应式断点）。
pub(crate) const MAIN_MIN_WIDTH: f64 = 960.0;
/// 主窗口允许缩小的最小逻辑高度（对齐 620px 低高屏保护阈值）。
pub(crate) const MAIN_MIN_HEIGHT: f64 = 620.0;
/// 判定窗口仍位于可见屏幕内所需的最小水平重叠像素。
const MIN_VISIBLE_HORIZONTAL_PX: i32 = 120;
/// 判定标题栏可被鼠标抓握拖动所需的最小垂直露出像素。
const MIN_VISIBLE_TITLEBAR_PX: i32 = 48;
/// 窗口顶部外边框允许略微探出工作区顶边的像素容差。
const TOP_BORDER_TOLERANCE_PX: i32 = 8;

/// 显示器可用工作区（物理像素及该屏 DPI 缩放比）。
#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) struct WorkAreaRect {
    /// 工作区左上角横坐标（物理像素）。
    pub(crate) x: i32,
    /// 工作区左上角纵坐标（物理像素）。
    pub(crate) y: i32,
    /// 工作区可用宽度（物理像素）。
    pub(crate) width: u32,
    /// 工作区可用高度（物理像素）。
    pub(crate) height: u32,
    /// 显示器 DPI 缩放因子。
    pub(crate) scale_factor: f64,
}

/// 窗口当前外框位置、内客户区尺寸及边框开销（物理像素）。
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) struct WindowBoundsSnapshot {
    /// 窗口外框左上角横坐标。
    pub(crate) outer_x: i32,
    /// 窗口外框左上角纵坐标。
    pub(crate) outer_y: i32,
    /// 窗口内客户区宽度。
    pub(crate) inner_width: u32,
    /// 窗口内客户区高度。
    pub(crate) inner_height: u32,
    /// 窗口左右原生边框总宽度开销。
    pub(crate) chrome_width: u32,
    /// 窗口上下原生标题栏与边框总高度开销。
    pub(crate) chrome_height: u32,
}

/// 窗口几何钳制结果：仅在尺寸或坐标需要修正时返回 Some。
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub(crate) struct ClampedWindowGeometry {
    /// 需修正的目标内客户区宽高（物理像素）。
    pub(crate) inner_size: Option<(u32, u32)>,
    /// 需修正的目标外框左上角坐标（物理像素）。
    pub(crate) outer_position: Option<(i32, i32)>,
}

/// 严格解析 `#rrggbb` 六位十六进制色值，供原生窗口背景色同步使用。
pub(crate) fn parse_hex_rgb(input: &str) -> Result<(u8, u8, u8), String> {
    let hex = input
        .trim()
        .strip_prefix('#')
        .ok_or_else(|| "窗口背景色必须为 #RRGGBB 格式。".to_owned())?;
    if hex.len() != 6 || !hex.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err("窗口背景色必须为 #RRGGBB 格式。".to_owned());
    }
    let ch = |s: &str| u8::from_str_radix(s, 16).map_err(|_| "窗口背景色通道无效。".to_owned());
    Ok((ch(&hex[0..2])?, ch(&hex[2..4])?, ch(&hex[4..6])?))
}

/// 计算工作区可容纳窗口外框后的非负剩余跨度（截断到 i32 范围）。
fn sat_slack(total: u32, used: u32) -> i32 {
    total.saturating_sub(used).min(i32::MAX as u32) as i32
}

/// 判断指定外框是否至少在某一可用工作区内保留可拖动标题栏区域。
fn find_containing_monitor(
    outer_x: i32,
    outer_y: i32,
    outer_width: u32,
    monitors: &[WorkAreaRect],
) -> Option<WorkAreaRect> {
    let left = i64::from(outer_x);
    let right = left + i64::from(outer_width);
    let min_overlap = i64::from(MIN_VISIBLE_HORIZONTAL_PX.min((outer_width / 2).max(1) as i32));
    monitors.iter().copied().find(|m| {
        let overlap = right.min(i64::from(m.x) + i64::from(m.width)) - left.max(i64::from(m.x));
        let y = i64::from(outer_y);
        let top_min = i64::from(m.y) - i64::from(TOP_BORDER_TOLERANCE_PX);
        let top_max = i64::from(m.y) + i64::from(m.height) - i64::from(MIN_VISIBLE_TITLEBAR_PX);
        overlap >= min_overlap && y >= top_min && y <= top_max
    })
}

/// 计算主窗口恢复后的最小尺寸与屏内安全边界；不触碰最大化态或缺失显示器列表时的窗口。
pub(crate) fn compute_clamped_geometry(
    snap: WindowBoundsSnapshot,
    is_maximized: bool,
    monitors: &[WorkAreaRect],
) -> ClampedWindowGeometry {
    if is_maximized || monitors.is_empty() || snap.inner_width == 0 || snap.inner_height == 0 {
        return ClampedWindowGeometry::default();
    }
    let cur_outer_w = snap.inner_width.saturating_add(snap.chrome_width);
    let current = find_containing_monitor(snap.outer_x, snap.outer_y, cur_outer_w, monitors);
    let target = current.unwrap_or(monitors[0]);
    let scale = Some(target.scale_factor)
        .filter(|s| s.is_finite() && *s > 0.0)
        .unwrap_or(1.0);
    let max_w = target.width.saturating_sub(snap.chrome_width).max(1);
    let max_h = target.height.saturating_sub(snap.chrome_height).max(1);
    let floor_w = ((MAIN_MIN_WIDTH * scale).round().max(1.0) as u32).min(max_w);
    let floor_h = ((MAIN_MIN_HEIGHT * scale).round().max(1.0) as u32).min(max_h);

    let next_w = snap.inner_width.max(floor_w).min(max_w);
    let next_h = snap.inner_height.max(floor_h).min(max_h);
    let size_changed = next_w != snap.inner_width || next_h != snap.inner_height;
    let slack_x = sat_slack(target.width, next_w.saturating_add(snap.chrome_width));
    let slack_y = sat_slack(target.height, next_h.saturating_add(snap.chrome_height));
    let (max_x, max_y) = (
        target.x.saturating_add(slack_x),
        target.y.saturating_add(slack_y),
    );
    let (next_x, next_y) = if current.is_none() {
        (
            target.x.saturating_add(slack_x / 2),
            target.y.saturating_add(slack_y / 2),
        )
    } else if size_changed {
        (
            snap.outer_x.clamp(target.x, max_x),
            snap.outer_y.clamp(target.y, max_y),
        )
    } else {
        (snap.outer_x, snap.outer_y)
    };
    let pos_changed = next_x != snap.outer_x || next_y != snap.outer_y;
    ClampedWindowGeometry {
        inner_size: size_changed.then_some((next_w, next_h)),
        outer_position: pos_changed.then_some((next_x, next_y)),
    }
}
