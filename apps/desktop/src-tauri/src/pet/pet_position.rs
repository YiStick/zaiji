// 管理桌崽窗口位置配置读写、多屏定位解析、关闭/拖拽位置记忆与实时移动命令。
use crate::{
    desktop_pet::{PET_LABEL, PetControl},
    pet_fengmo_follow::AreaRect,
    pet_position_math::{
        MonitorWork, PetPositionAnchor, PetPositionConfig, PetSavedPosition,
        compute_anchor_position, is_valid_saved_position, primary_monitor_work,
        resolve_open_position,
    },
    pet_position_store::{read_position_config_at, save_position_config_at},
};
use std::path::PathBuf;
use tauri::{AppHandle, Emitter, Manager, Monitor, PhysicalPosition, Position};

// 广播给主窗口的位置配置变更事件名。
const PET_POSITION_EVENT: &str = "desktop-pet-position";

/// 定位桌崽位置配置文件 `app_config_dir()/desktop-pet-position.json`。
fn position_config_path(app: &AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_config_dir()
        .map(|folder| folder.join("desktop-pet-position.json"))
        .map_err(|error| format!("无法定位桌宠位置设置：{error}"))
}

/// 将 Tauri Monitor 转换为带物理工作区和缩放因子的纯结构体。
fn to_monitor_work(monitor: &Monitor, is_primary: bool) -> MonitorWork {
    let area = monitor.work_area();
    MonitorWork {
        work: AreaRect {
            left: area.position.x,
            top: area.position.y,
            width: area.size.width as i32,
            height: area.size.height as i32,
        },
        scale: monitor.scale_factor().max(1.0),
        is_primary,
    }
}

/// 采集当前在线的全部显示器工作区，并准确标记主显示器。
fn collect_monitors(app: &AppHandle) -> Vec<MonitorWork> {
    let primary = app.primary_monitor().ok().flatten();
    let primary_key = primary.as_ref().map(|item| {
        let pos = item.position();
        let size = item.size();
        (pos.x, pos.y, size.width, size.height)
    });
    if let Ok(list) = app.available_monitors()
        && !list.is_empty()
    {
        let mut works: Vec<MonitorWork> = list
            .iter()
            .map(|item| {
                let pos = item.position();
                let size = item.size();
                let is_primary = primary_key == Some((pos.x, pos.y, size.width, size.height));
                to_monitor_work(item, is_primary)
            })
            .collect();
        if !works.iter().any(|item| item.is_primary)
            && let Some(first) = works.first_mut()
        {
            first.is_primary = true;
        }
        return works;
    }
    primary
        .as_ref()
        .map(|item| vec![to_monitor_work(item, true)])
        .unwrap_or_default()
}

/// 读取已持久化的位置配置；异常时安全回退默认右下角 + 记忆上次位置。
fn read_position_config(app: &AppHandle) -> PetPositionConfig {
    position_config_path(app)
        .map(|path| read_position_config_at(&path))
        .unwrap_or_default()
}

/// 计算新建桌崽窗口时应使用的物理坐标（调用方已持有 PetControl 锁）。
pub(crate) fn resolve_pet_window_position(app: &AppHandle) -> Option<(i32, i32)> {
    let config = read_position_config(app);
    let monitors = collect_monitors(app);
    resolve_open_position(&config, &monitors)
}

/// 若桌宠当前已开启，将其立即移动到指定快捷锚点并同步逢魔跟随浮窗。
fn move_running_pet_to_anchor(app: &AppHandle, anchor: PetPositionAnchor) -> Result<(), String> {
    let Some(window) = app.get_webview_window(PET_LABEL) else {
        return Ok(());
    };
    let monitors = collect_monitors(app);
    let Some(primary) = primary_monitor_work(&monitors) else {
        return Ok(());
    };
    let (x, y) = compute_anchor_position(primary.work, primary.scale, anchor);
    window
        .set_position(Position::Physical(PhysicalPosition::new(x, y)))
        .map_err(|error| format!("无法移动桌宠窗口：{error}"))?;
    crate::pet_fengmo_window::sync_follow_pet(app);
    Ok(())
}

/// 记录当前桌崽窗口外框物理坐标为 `lastPosition`（调用方已持有 PetControl 锁）。
pub(crate) fn record_current_pet_position_locked(app: &AppHandle) {
    let Some(window) = app.get_webview_window(PET_LABEL) else {
        return;
    };
    let Ok(pos) = window.outer_position() else {
        return;
    };
    let saved = PetSavedPosition { x: pos.x, y: pos.y };
    if !is_valid_saved_position(saved) {
        return;
    }
    let Ok(path) = position_config_path(app) else {
        return;
    };
    let mut config = read_position_config_at(&path);
    if config.last_position == Some(saved) {
        return;
    }
    config.last_position = Some(saved);
    if save_position_config_at(&path, &config).is_ok() {
        let _ = app.emit(PET_POSITION_EVENT, &config);
    }
}

/// 供拖拽结束、应用退出与窗口关闭调用的线程安全位置记忆入口。
pub(crate) fn record_current_pet_position(app: &AppHandle) {
    let control = app.state::<PetControl>();
    if let Ok(_guard) = control.0.lock() {
        record_current_pet_position_locked(app);
    }
}

/// 读取桌崽位置配置（含默认锚点、记忆开关及上次坐标）。
#[tauri::command]
pub(crate) async fn get_desktop_pet_position(
    app: AppHandle,
    control: tauri::State<'_, PetControl>,
) -> Result<PetPositionConfig, String> {
    let _guard = control.0.lock().map_err(|error| error.to_string())?;
    Ok(read_position_config(&app))
}

/// 切换 5 点快捷锚点：保存新锚点、清空旧拖动记忆，并在桌宠开启时立即移动到目标位置。
#[tauri::command]
pub(crate) async fn set_desktop_pet_position_anchor(
    app: AppHandle,
    control: tauri::State<'_, PetControl>,
    anchor: PetPositionAnchor,
) -> Result<PetPositionConfig, String> {
    let _guard = control.0.lock().map_err(|error| error.to_string())?;
    let path = position_config_path(&app)?;
    let mut config = read_position_config_at(&path);
    config.anchor = anchor;
    config.last_position = None;
    save_position_config_at(&path, &config)?;
    move_running_pet_to_anchor(&app, anchor)?;
    let _ = app.emit(PET_POSITION_EVENT, &config);
    Ok(config)
}

/// 切换是否记忆桌崽上次关闭的位置。
#[tauri::command]
pub(crate) async fn set_desktop_pet_remember_position(
    app: AppHandle,
    control: tauri::State<'_, PetControl>,
    remember: bool,
) -> Result<PetPositionConfig, String> {
    let _guard = control.0.lock().map_err(|error| error.to_string())?;
    let path = position_config_path(&app)?;
    let mut config = read_position_config_at(&path);
    config.remember_last_position = remember;
    save_position_config_at(&path, &config)?;
    let _ = app.emit(PET_POSITION_EVENT, &config);
    Ok(config)
}

/// 恢复桌崽默认位置配置（右下角 + 开启记忆上次关闭位置），若桌宠已开启则立即归位。
#[tauri::command]
pub(crate) async fn reset_desktop_pet_position(
    app: AppHandle,
    control: tauri::State<'_, PetControl>,
) -> Result<PetPositionConfig, String> {
    let _guard = control.0.lock().map_err(|error| error.to_string())?;
    let path = position_config_path(&app)?;
    let config = PetPositionConfig::default();
    save_position_config_at(&path, &config)?;
    move_running_pet_to_anchor(&app, config.anchor)?;
    let _ = app.emit(PET_POSITION_EVENT, &config);
    Ok(config)
}
