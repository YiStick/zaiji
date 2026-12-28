//! 主窗口最小尺寸兜底绑定、多屏边界应用与 Windows 原生标题栏暗亮色/底色同步命令。

#[path = "window_appearance_math.rs"]
mod math;

pub(crate) use math::{MAIN_MIN_HEIGHT, MAIN_MIN_WIDTH};
use math::{WindowBoundsSnapshot, WorkAreaRect, compute_clamped_geometry, parse_hex_rgb};

use tauri::{
    AppHandle, LogicalSize, Manager, Monitor, PhysicalPosition, PhysicalSize, Position, Size,
    Theme, WebviewWindow, window::Color,
};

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
        .iter()
        .map(to_work_area)
        .collect();
    if let Ok(all) = main.available_monitors() {
        for rect in all.iter().map(to_work_area) {
            let dup = monitors.iter().any(|m| {
                (m.x, m.y, m.width, m.height) == (rect.x, rect.y, rect.width, rect.height)
            });
            if !dup {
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

/// 同步主窗口 Windows 原生标题栏暗亮色模式与 WebView2 窗口底色（仅允许主工作台窗口调用）。
#[tauri::command]
pub(crate) fn sync_main_window_appearance(
    window: WebviewWindow,
    app: AppHandle,
    dark: bool,
    background_hex: String,
) -> Result<(), String> {
    crate::window_acl::require_main_window(&window)?;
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
