// 逢魔查题浮窗的显示器工作区查询、无锁程序定位与桌崽实时跟随事件联动。
use crate::{
    pet_fengmo_follow::{AreaRect, DOCK_GAP, follow_position, popup_physical_size},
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

/// 先在叶子内存锁内登记预期坐标再在锁外设置窗口物理位置，过滤自身引发的 `Moved` 回声且零跨线程死锁。
pub(crate) fn move_popup_unlocked(
    control: &FengmoPopupControl,
    window: &WebviewWindow,
    pos: (i32, i32),
) -> Result<(), String> {
    if let Ok(mut state) = control.state.lock() {
        state.last_programmatic_pos = Some(pos);
    }
    window
        .set_position(Position::Physical(PhysicalPosition::new(pos.0, pos.1)))
        .map_err(|error| format!("无法定位逢魔查题窗：{error}"))
}

/// 按已快照的展开高度与手调偏移在锁外计算浮窗目标坐标。
pub(crate) fn compute_target_for_snapshot(
    app: &AppHandle,
    popup_height: f64,
    custom_offset: Option<(i32, i32)>,
) -> Result<Option<(i32, i32)>, String> {
    let pet_win = app.get_webview_window(crate::desktop_pet::PET_LABEL);
    let Some((work, scale)) = monitor_work_and_scale(app, pet_win.as_ref())? else {
        return Ok(None);
    };
    let popup = popup_physical_size(popup_height, scale);
    let gap = (DOCK_GAP * scale).round() as i32;
    Ok(Some(follow_position(
        work,
        pet_rect(app),
        popup,
        gap,
        custom_offset,
    )))
}

/// 在不持内存锁的前提下，将可见且开启跟随的逢魔浮窗同步到桌崽旁。
pub(crate) fn apply_follow_unlocked(
    app: &AppHandle,
    control: &FengmoPopupControl,
) -> Result<(), String> {
    let (follow_pet, popup_height, custom_offset) = {
        let state = control.state.lock().map_err(|error| error.to_string())?;
        (state.follow_pet, state.popup_height(), state.custom_offset)
    };
    if !follow_pet {
        return Ok(());
    }
    let Some(popup) = app.get_webview_window(PET_FENGMO_LABEL) else {
        return Ok(());
    };
    if !popup.is_visible().unwrap_or(false) {
        return Ok(());
    }
    if let Some(target) = compute_target_for_snapshot(app, popup_height, custom_offset)? {
        move_popup_unlocked(control, &popup, target)?;
    }
    Ok(())
}

/// 桌崽移动或拖拽结束时同步逢魔浮窗位置；状态锁仅纳秒级快照字段，绝不跨窗口调用持锁。
pub(crate) fn sync_follow_pet(app: &AppHandle) {
    let control = app.state::<FengmoPopupControl>();
    let _ = apply_follow_unlocked(app, &control);
}

/// 逢魔浮窗移动时先在锁外读取桌崽坐标，再在叶子内存锁内更新手调偏移。
pub(crate) fn on_fengmo_moved(app: &AppHandle, pos: PhysicalPosition<i32>) {
    let pet_pos = pet_rect(app).map(|rect| (rect.left, rect.top));
    let control = app.state::<FengmoPopupControl>();
    if let Ok(mut state) = control.state.lock() {
        state.record_user_move((pos.x, pos.y), pet_pos);
    }
}

/// 桌崽销毁后自动隐藏逢魔浮窗，避免小窗孤立残留在桌面上。
pub(crate) fn hide_on_pet_destroyed(app: &AppHandle) {
    if let Some(existing) = app.get_webview_window(PET_FENGMO_LABEL) {
        let _ = existing.hide();
    }
}
