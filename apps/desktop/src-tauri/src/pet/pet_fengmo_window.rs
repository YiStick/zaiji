// 管理桌崽旁的独立透明置顶逢魔查题浮窗：开关复用、动态收起展开与跟随命令入口。
use crate::{
    pet_fengmo_follow::{
        FengmoFollowState, POPUP_HEIGHT_COLLAPSED, POPUP_WIDTH, popup_physical_size,
        resize_anchored_position,
    },
    pet_fengmo_sync::{
        apply_follow_locked, compute_target_position, monitor_work_and_scale,
        move_popup_programmatically,
    },
};
use std::sync::Mutex;
use tauri::{
    AppHandle, Emitter, LogicalSize, Manager, PhysicalSize, Size, WebviewUrl, WebviewWindowBuilder,
};

// 重新导出窗口事件联动钩子，供 app_windows 与 desktop_pet_drag 统一调用。
pub(crate) use crate::pet_fengmo_sync::{hide_on_pet_destroyed, on_fengmo_moved, sync_follow_pet};

// 逢魔悬浮查题窗固定标识；窗口状态插件不接管其尺寸与停靠位置。
pub const PET_FENGMO_LABEL: &str = "pet-fengmo";

// 串行保护逢魔查题浮窗的创建、隐藏、展开及桌崽跟随状态。
#[derive(Default)]
pub(crate) struct FengmoPopupControl(pub Mutex<FengmoFollowState>);

/// 打开或复用逢魔置顶查题浮窗；跟随开启时清零手调偏移并按当前展开高度停靠桌崽旁。
#[tauri::command]
pub(crate) async fn open_pet_fengmo(
    app: AppHandle,
    control: tauri::State<'_, FengmoPopupControl>,
) -> Result<(), String> {
    let mut state = control.0.lock().map_err(|error| error.to_string())?;
    if state.follow_pet {
        state.custom_offset = None;
    }
    if let Some(existing) = app.get_webview_window(PET_FENGMO_LABEL) {
        if state.follow_pet
            && let Some(pos) = compute_target_position(&app, &state)?
        {
            move_popup_programmatically(&existing, &mut state, pos)?;
        }
        if existing.is_minimized().unwrap_or(false) {
            existing
                .unminimize()
                .map_err(|error| format!("无法恢复逢魔查题窗：{error}"))?;
        }
        existing
            .show()
            .map_err(|error| format!("无法显示逢魔查题窗：{error}"))?;
        existing
            .set_focus()
            .map_err(|error| format!("无法聚焦逢魔查题窗：{error}"))?;
        let _ = app.emit_to(PET_FENGMO_LABEL, "pet-fengmo-focus", ());
        return Ok(());
    }
    // 首次创建采用收起态紧凑透明圆角尺寸，定位后再显示聚焦以防首帧闪动。
    state.expanded = false;
    state.popup_height = POPUP_HEIGHT_COLLAPSED;
    let target = compute_target_position(&app, &state)?;
    let window = WebviewWindowBuilder::new(
        &app,
        PET_FENGMO_LABEL,
        WebviewUrl::App("pet-fengmo.html".into()),
    )
    .title("崽记 · 逢魔答题")
    .inner_size(POPUP_WIDTH, POPUP_HEIGHT_COLLAPSED)
    .decorations(false)
    .transparent(true)
    .background_color(tauri::window::Color(0, 0, 0, 0))
    .shadow(false)
    .resizable(false)
    .maximizable(false)
    .minimizable(false)
    .always_on_top(true)
    .skip_taskbar(true)
    .focused(true)
    .visible(false)
    .build()
    .map_err(|error| format!("无法创建逢魔查题窗：{error}"))?;
    if let Some(pos) = target {
        move_popup_programmatically(&window, &mut state, pos)?;
    }
    window
        .show()
        .map_err(|error| format!("无法显示逢魔查题窗：{error}"))?;
    window
        .set_focus()
        .map_err(|error| format!("无法聚焦逢魔查题窗：{error}"))?;
    Ok(())
}

/// 隐藏逢魔查题浮窗以复用 WebView2，保证二次打开秒开；窗口未创建时直接返回成功。
#[tauri::command]
pub(crate) async fn close_pet_fengmo(
    app: AppHandle,
    control: tauri::State<'_, FengmoPopupControl>,
) -> Result<(), String> {
    let _state = control.0.lock().map_err(|error| error.to_string())?;
    if let Some(existing) = app.get_webview_window(PET_FENGMO_LABEL) {
        existing
            .hide()
            .map_err(|error| format!("无法隐藏逢魔查题窗：{error}"))?;
    }
    Ok(())
}

/// 切换浮窗展开/收起及动态拟合高度；保持当前横坐标与顶部不动，仅贴底越界时向上钳制进工作区。
#[tauri::command]
pub(crate) async fn set_pet_fengmo_expanded(
    app: AppHandle,
    control: tauri::State<'_, FengmoPopupControl>,
    expanded: bool,
    height: Option<f64>,
) -> Result<(), String> {
    let mut state = control.0.lock().map_err(|error| error.to_string())?;
    let Some(target_height) = state.update_layout(expanded, height) else {
        return Ok(());
    };
    let Some(window) = app.get_webview_window(PET_FENGMO_LABEL) else {
        return Ok(());
    };
    let monitor_info = monitor_work_and_scale(&app, Some(&window)).ok().flatten();
    if let Some((_, scale)) = monitor_info {
        let (pw, ph) = popup_physical_size(target_height, scale);
        window
            .set_size(Size::Physical(PhysicalSize::new(pw as u32, ph as u32)))
            .map_err(|error| format!("无法调整逢魔查题窗尺寸：{error}"))?;
    } else {
        window
            .set_size(Size::Logical(LogicalSize::new(POPUP_WIDTH, target_height)))
            .map_err(|error| format!("无法调整逢魔查题窗尺寸：{error}"))?;
    }
    if let Ok(pos) = window.outer_position()
        && let Some((work, scale)) = monitor_info
    {
        let popup_phys = popup_physical_size(target_height, scale);
        let anchored = resize_anchored_position(work, (pos.x, pos.y), popup_phys);
        if anchored != (pos.x, pos.y) {
            move_popup_programmatically(&window, &mut state, anchored)?;
        } else {
            state.last_programmatic_pos = Some(anchored);
        }
    }
    Ok(())
}

/// 读取当前是否开启跟随桌崽移动（默认 true）。
#[tauri::command]
pub(crate) fn get_pet_fengmo_follow(
    control: tauri::State<'_, FengmoPopupControl>,
) -> Result<bool, String> {
    let state = control.0.lock().map_err(|error| error.to_string())?;
    Ok(state.follow_pet)
}

/// 切换跟随桌崽开关；重新开启跟随且浮窗可见时立即清除手调偏移并吸附回桌崽旁。
#[tauri::command]
pub(crate) async fn set_pet_fengmo_follow(
    app: AppHandle,
    control: tauri::State<'_, FengmoPopupControl>,
    follow: bool,
) -> Result<bool, String> {
    let mut state = control.0.lock().map_err(|error| error.to_string())?;
    let next = state.set_follow(follow);
    if next {
        apply_follow_locked(&app, &mut state)?;
    }
    Ok(next)
}

/// 应用退出时彻底销毁逢魔查题浮窗，防止残留后台窗口进程。
pub(crate) fn destroy_pet_fengmo(app: &AppHandle) {
    if let Some(existing) = app.get_webview_window(PET_FENGMO_LABEL) {
        let _ = existing.destroy();
    }
}

#[cfg(test)]
#[path = "pet_fengmo_window_tests.rs"]
mod tests;
