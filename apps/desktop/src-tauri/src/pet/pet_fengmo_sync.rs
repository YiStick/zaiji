// 逢魔查题浮窗的显示器工作区查询、程序定位与桌崽实时跟随事件联动。
use crate::{
    pet_fengmo_follow::{
        AreaRect, DOCK_GAP, FengmoFollowState, follow_position, popup_physical_size,
    },
    pet_fengmo_window::{FengmoPopupControl, PET_FENGMO_LABEL},
};
use tauri::{AppHandle, Manager, PhysicalPosition, Position, WebviewWindow};

/// 获取参考窗口所在显示器的工作区与缩放因子，缺失时回退主显示器。
pub(crate) fn monitor_work_and_scale(
    app: &AppHandle,
    reference: Option<&WebviewWindow>,
) -> Result<Option<(AreaRect, f64)>, String> {
    let monitor = match reference {
        Some(window) => window
            .current_monitor()
            .map_err(|error| error.to_string())?
            .or(app.primary_monitor().map_err(|error| error.to_string())?),
        None => app.primary_monitor().map_err(|error| error.to_string())?,
    };
    let Some(monitor) = monitor else {
        return Ok(None);
    };
    let area = monitor.work_area();
    let work = AreaRect {
        left: area.position.x,
        top: area.position.y,
        width: area.size.width as i32,
        height: area.size.height as i32,
    };
    Ok(Some((work, monitor.scale_factor().max(1.0))))
}

/// 读取当前桌崽窗口的物理外框矩形；未开启桌崽时返回 None。
pub(crate) fn pet_rect(app: &AppHandle) -> Option<AreaRect> {
    let window = app.get_webview_window(crate::desktop_pet::PET_LABEL)?;
    let pos = window.outer_position().ok()?;
    let size = window.outer_size().ok()?;
    Some(AreaRect {
        left: pos.x,
        top: pos.y,
        width: size.width as i32,
        height: size.height as i32,
    })
}

/// 由程序设置浮窗物理位置，并先行记录坐标以过滤自身引发的 `Moved` 回声。
pub(crate) fn move_popup_programmatically(
    window: &WebviewWindow,
    state: &mut FengmoFollowState,
    pos: (i32, i32),
) -> Result<(), String> {
    state.last_programmatic_pos = Some(pos);
    window
        .set_position(Position::Physical(PhysicalPosition::new(pos.0, pos.1)))
        .map_err(|error| format!("无法定位逢魔查题窗：{error}"))
}

/// 按当前跟随状态与展开高度计算浮窗目标坐标。
pub(crate) fn compute_target_position(
    app: &AppHandle,
    state: &FengmoFollowState,
) -> Result<Option<(i32, i32)>, String> {
    let pet_win = app.get_webview_window(crate::desktop_pet::PET_LABEL);
    let Some((work, scale)) = monitor_work_and_scale(app, pet_win.as_ref())? else {
        return Ok(None);
    };
    let popup = popup_physical_size(state.popup_height(), scale);
    let gap = (DOCK_GAP * scale).round() as i32;
    Ok(Some(follow_position(
        work,
        pet_rect(app),
        popup,
        gap,
        state.custom_offset,
    )))
}

/// 在已持有状态锁的情况下，将可见且开启跟随的逢魔浮窗同步到桌崽旁。
pub(crate) fn apply_follow_locked(
    app: &AppHandle,
    state: &mut FengmoFollowState,
) -> Result<(), String> {
    if !state.follow_pet {
        return Ok(());
    }
    let Some(popup) = app.get_webview_window(PET_FENGMO_LABEL) else {
        return Ok(());
    };
    if !popup.is_visible().unwrap_or(false) {
        return Ok(());
    }
    if let Some(target) = compute_target_position(app, state)? {
        move_popup_programmatically(&popup, state, target)?;
    }
    Ok(())
}

/// 桌崽移动或拖拽结束时同步逢魔浮窗位置；使用 `try_lock` 避免高频事件阻塞或死锁。
pub(crate) fn sync_follow_pet(app: &AppHandle) {
    let control = app.state::<FengmoPopupControl>();
    if let Ok(mut state) = control.0.try_lock() {
        let _ = apply_follow_locked(app, &mut state);
    }
}

/// 逢魔浮窗移动时记录用户手调偏移；使用 `try_lock` 与程序坐标比对过滤回声。
pub(crate) fn on_fengmo_moved(app: &AppHandle, pos: PhysicalPosition<i32>) {
    let control = app.state::<FengmoPopupControl>();
    if let Ok(mut state) = control.0.try_lock() {
        let pet_pos = pet_rect(app).map(|rect| (rect.left, rect.top));
        state.record_user_move((pos.x, pos.y), pet_pos);
    }
}

/// 桌崽销毁后自动隐藏逢魔浮窗，避免小窗孤立残留在桌面上。
pub(crate) fn hide_on_pet_destroyed(app: &AppHandle) {
    if let Some(existing) = app.get_webview_window(PET_FENGMO_LABEL) {
        let _ = existing.hide();
    }
}
