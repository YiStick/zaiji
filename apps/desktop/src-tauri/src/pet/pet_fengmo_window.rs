// 管理桌崽旁的独立透明置顶逢魔查题浮窗：异步操作锁与纯内存状态锁物理分离，根除 UI/Tokio 线程死锁。
use crate::{
    pet_fengmo_follow::{
        FengmoFollowState, POPUP_HEIGHT_COLLAPSED, POPUP_WIDTH, popup_physical_size,
        resize_anchored_position,
    },
    pet_fengmo_sync::{
        apply_follow_unlocked, compute_target_for_snapshot, monitor_work_and_scale,
        move_popup_unlocked,
    },
};
use std::sync::Mutex;
use tauri::{
    AppHandle, Emitter, LogicalSize, Manager, PhysicalSize, Size, WebviewUrl, WebviewWindowBuilder,
};

pub(crate) use crate::pet_fengmo_sync::{hide_on_pet_destroyed, on_fengmo_moved, sync_follow_pet};

pub const PET_FENGMO_LABEL: &str = "pet-fengmo";

/// 逢魔查题浮窗双锁控制器：`op_lock` 仅在 Tokio 异步命令间串行化窗口操作；
/// `state` 为纯内存叶子锁（铁律：持有 `state` 期间严禁调用任何 `WebviewWindow` / `Monitor` / I/O API！）。
#[derive(Default)]
pub(crate) struct FengmoPopupControl {
    pub(crate) op_lock: tauri::async_runtime::Mutex<()>,
    pub(crate) state: Mutex<FengmoFollowState>,
}

/// 打开或复用逢魔置顶查题浮窗；跟随开启时清零手调偏移并按当前展开高度停靠桌崽旁。
#[tauri::command]
pub(crate) async fn open_pet_fengmo(
    app: AppHandle,
    control: tauri::State<'_, FengmoPopupControl>,
) -> Result<(), String> {
    let _op = control.op_lock.lock().await;
    if let Some(existing) = app.get_webview_window(PET_FENGMO_LABEL) {
        let snapshot = {
            let mut state = control.state.lock().map_err(|error| error.to_string())?;
            if state.follow_pet {
                state.custom_offset = None;
            }
            (state.follow_pet, state.popup_height(), state.custom_offset)
        };
        if snapshot.0
            && let Some(pos) = compute_target_for_snapshot(&app, snapshot.1, snapshot.2)?
        {
            move_popup_unlocked(&control, &existing, pos)?;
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
    let snapshot = {
        let mut state = control.state.lock().map_err(|error| error.to_string())?;
        if state.follow_pet {
            state.custom_offset = None;
        }
        state.expanded = false;
        state.popup_height = POPUP_HEIGHT_COLLAPSED;
        (state.popup_height(), state.custom_offset)
    };
    let target = compute_target_for_snapshot(&app, snapshot.0, snapshot.1)?;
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
        move_popup_unlocked(&control, &window, pos)?;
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
    let _op = control.op_lock.lock().await;
    if let Some(existing) = app.get_webview_window(PET_FENGMO_LABEL) {
        existing
            .hide()
            .map_err(|error| format!("无法隐藏逢魔查题窗：{error}"))?;
    }
    Ok(())
}

/// 切换浮窗展开/收起及动态拟合高度；全程不在持有内存锁时调用窗口接口。
#[tauri::command]
pub(crate) async fn set_pet_fengmo_expanded(
    app: AppHandle,
    control: tauri::State<'_, FengmoPopupControl>,
    expanded: bool,
    height: Option<f64>,
) -> Result<(), String> {
    let _op = control.op_lock.lock().await;
    let target_height = {
        let mut state = control.state.lock().map_err(|error| error.to_string())?;
        state.update_layout(expanded, height)
    };
    let Some(target_height) = target_height else {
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
            move_popup_unlocked(&control, &window, anchored)?;
        } else if let Ok(mut state) = control.state.lock() {
            state.last_programmatic_pos = Some(anchored);
        }
    }
    Ok(())
}

/// 异步读取当前是否开启跟随桌崽移动（默认 true）。
#[tauri::command]
pub(crate) async fn get_pet_fengmo_follow(
    control: tauri::State<'_, FengmoPopupControl>,
) -> Result<bool, String> {
    let state = control.state.lock().map_err(|error| error.to_string())?;
    Ok(state.follow_pet)
}

/// 切换跟随桌崽开关；重新开启跟随且浮窗可见时立即清除手调偏移并吸附回桌崽旁。
#[tauri::command]
pub(crate) async fn set_pet_fengmo_follow(
    app: AppHandle,
    control: tauri::State<'_, FengmoPopupControl>,
    follow: bool,
) -> Result<bool, String> {
    let _op = control.op_lock.lock().await;
    let next = {
        let mut state = control.state.lock().map_err(|error| error.to_string())?;
        state.set_follow(follow)
    };
    if next {
        apply_follow_unlocked(&app, &control)?;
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
