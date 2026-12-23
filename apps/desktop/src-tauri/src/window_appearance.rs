// 主窗口最小尺寸兜底钳制、断屏防丢失校正与 Windows 原生标题栏暗亮色/底色同步。
use tauri::{
    AppHandle, LogicalSize, Manager, Monitor, PhysicalPosition, PhysicalSize, Position, Size,
    Theme, WebviewWindow, window::Color,
};

/// 主窗口允许缩小的最小逻辑宽高（对齐全仓 960px 响应式断点与 600px 低高屏保护）。
pub(crate) const MAIN_MIN_WIDTH: f64 = 960.0;
pub(crate) const MAIN_MIN_HEIGHT: f64 = 620.0;
/// 判定窗口标题栏仍位于可见屏幕内所需的露出像素与顶部细边框容差。
const MIN_VISIBLE_HORIZONTAL_PX: i32 = 120;
const MIN_VISIBLE_TITLEBAR_PX: i32 = 48;
const TOP_BORDER_TOLERANCE_PX: i32 = 8;

/// 显示器可用工作区（物理像素及该屏 DPI 缩放比）。
#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) struct WorkAreaRect {
    pub(crate) x: i32,
    pub(crate) y: i32,
    pub(crate) width: u32,
    pub(crate) height: u32,
    pub(crate) scale_factor: f64,
}

/// 窗口当前外框位置、内客户区尺寸及边框开销（物理像素）。
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) struct WindowBoundsSnapshot {
    pub(crate) outer_x: i32,
    pub(crate) outer_y: i32,
    pub(crate) inner_width: u32,
    pub(crate) inner_height: u32,
    pub(crate) chrome_width: u32,
    pub(crate) chrome_height: u32,
}

/// 窗口几何钳制结果：仅在尺寸或坐标需要修正时返回 Some。
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub(crate) struct ClampedWindowGeometry {
    pub(crate) inner_size: Option<(u32, u32)>,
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

/// 将 Tauri 显示器对象转换为物理工作区结构。
fn to_work_area(mon: &Monitor) -> WorkAreaRect {
    let wa = mon.work_area();
    WorkAreaRect {
        x: wa.position.x,
        y: wa.position.y,
        width: wa.size.width,
        height: wa.size.height,
        scale_factor: mon.scale_factor(),
    }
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
    let scale = if target.scale_factor.is_finite() && target.scale_factor > 0.0 {
        target.scale_factor
    } else {
        1.0
    };
    let max_w = target.width.saturating_sub(snap.chrome_width).max(1);
    let max_h = target.height.saturating_sub(snap.chrome_height).max(1);
    let floor_w = ((MAIN_MIN_WIDTH * scale).round().max(1.0) as u32).min(max_w);
    let floor_h = ((MAIN_MIN_HEIGHT * scale).round().max(1.0) as u32).min(max_h);

    let next_w = snap.inner_width.max(floor_w).min(max_w);
    let next_h = snap.inner_height.max(floor_h).min(max_h);
    let size_changed = next_w != snap.inner_width || next_h != snap.inner_height;
    let slack_x = sat_slack(target.width, next_w.saturating_add(snap.chrome_width));
    let slack_y = sat_slack(target.height, next_h.saturating_add(snap.chrome_height));

    let (next_x, next_y) = if current.is_none() {
        (
            target.x.saturating_add(slack_x / 2),
            target.y.saturating_add(slack_y / 2),
        )
    } else if size_changed {
        (
            snap.outer_x
                .clamp(target.x, target.x.saturating_add(slack_x)),
            snap.outer_y
                .clamp(target.y, target.y.saturating_add(slack_y)),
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

/// 在恢复或显示主窗口前强制绑定最小尺寸，并校正旧版存档中过小或断屏遗留的屏外位置。
pub(crate) fn enforce_main_window_bounds(main: &WebviewWindow) {
    let _ = main.set_min_size(Some(LogicalSize::new(MAIN_MIN_WIDTH, MAIN_MIN_HEIGHT)));
    if main.is_maximized().unwrap_or(false) {
        return;
    }
    let (Ok(inner), Ok(outer), Ok(pos)) =
        (main.inner_size(), main.outer_size(), main.outer_position())
    else {
        return;
    };
    let mut monitors: Vec<WorkAreaRect> = main
        .primary_monitor()
        .ok()
        .flatten()
        .map(|m| to_work_area(&m))
        .into_iter()
        .collect();
    if let Ok(all) = main.available_monitors() {
        for rect in all.iter().map(to_work_area) {
            if !monitors
                .iter()
                .any(|m| (m.x, m.y, m.width, m.height) == (rect.x, rect.y, rect.width, rect.height))
            {
                monitors.push(rect);
            }
        }
    }
    let snapshot = WindowBoundsSnapshot {
        outer_x: pos.x,
        outer_y: pos.y,
        inner_width: inner.width,
        inner_height: inner.height,
        chrome_width: outer.width.saturating_sub(inner.width),
        chrome_height: outer.height.saturating_sub(inner.height),
    };
    let clamped = compute_clamped_geometry(snapshot, false, &monitors);
    if let Some((w, h)) = clamped.inner_size {
        let _ = main.set_size(Size::Physical(PhysicalSize::new(w, h)));
    }
    if let Some((x, y)) = clamped.outer_position {
        let _ = main.set_position(Position::Physical(PhysicalPosition::new(x, y)));
    }
}

/// 同步主窗口 Windows 原生标题栏暗亮色模式与 WebView2 窗口底色，消除暗色亮栏与拖拽漏白。
#[tauri::command]
pub(crate) fn sync_main_window_appearance(
    app: AppHandle,
    dark: bool,
    background_hex: String,
) -> Result<(), String> {
    let (r, g, b) = parse_hex_rgb(&background_hex)?;
    let main = app
        .get_webview_window("main")
        .ok_or_else(|| "工作台窗口不存在".to_owned())?;
    let _ = main.set_theme(Some(if dark { Theme::Dark } else { Theme::Light }));
    let _ = main.set_background_color(Some(Color(r, g, b, 255)));
    Ok(())
}

#[cfg(test)]
#[path = "window_appearance_tests.rs"]
mod tests;
