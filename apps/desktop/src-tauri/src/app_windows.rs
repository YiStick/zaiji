// 崽记单实例、窗口状态、唤醒与退出；托盘和桌宠通过最小权限跨窗命令复用已有主窗口。
use crate::window_acl::{require_main_or_pet_window, require_main_window};
use serde::Serialize;
#[rustfmt::skip]
use tauri::{AppHandle, Emitter, Manager, WebviewWindow, Window, WindowEvent, Wry, plugin::TauriPlugin};
use tauri_plugin_window_state::StateFlags;

/// 桌宠向主窗口静默委托执行多开方案启停或窗口置前的跨窗载荷。
#[derive(Clone, Serialize, PartialEq, Eq, Debug)]
#[serde(rename_all = "camelCase")]
#[rustfmt::skip]
struct PetPresetActionPayload { action: String, preset_id: String }

/// 主窗口向桌宠回推多开执行气泡或错误提示的跨窗载荷。
#[derive(Clone, Serialize, PartialEq, Eq, Debug)]
#[serde(rename_all = "camelCase")]
#[rustfmt::skip]
struct PetPresetFeedbackPayload { level: String, message: String }

/// 校验桌宠委托的多开操作与方案标识，阻断非法动作或控制字符。
#[rustfmt::skip]
fn validate_pet_preset_action(action: &str, preset_id: &str) -> Result<PetPresetActionPayload, String> {
    if !matches!(action, "start" | "close" | "front") { return Err("不支持的多开方案操作。".into()); }
    let trimmed = preset_id.trim();
    if trimmed.is_empty() || trimmed.chars().count() > 64 || trimmed.chars().any(char::is_control) {
        return Err("多开方案标识无效。".into());
    }
    Ok(PetPresetActionPayload { action: action.to_string(), preset_id: trimmed.to_string() })
}

/// 校验回推给桌宠气泡的反馈级别和消息长度。
#[rustfmt::skip]
fn validate_pet_preset_feedback(level: &str, message: &str) -> Result<PetPresetFeedbackPayload, String> {
    if !matches!(level, "info" | "error") { return Err("桌宠多开反馈级别无效。".into()); }
    let trimmed = message.trim();
    if trimmed.is_empty() || trimmed.chars().count() > 240 || trimmed.chars().any(char::is_control) {
        return Err("桌宠多开反馈内容无效。".into());
    }
    Ok(PetPresetFeedbackPayload { level: level.to_string(), message: trimmed.to_string() })
}

/// 单实例插件须先于其他插件注册；重复启动只唤醒原来的主窗口。
#[rustfmt::skip]
pub(crate) fn single_instance_plugin() -> TauriPlugin<Wry> {
    crate::single_instance_win32::init(|app, _args, _cwd| {
        if let Err(e) = restore_main_window(app) { crate::diagnostics::backend_log::warn("ui", &format!("重复启动后无法恢复崽记窗口：{e}")); }
    })
}

/// 启动时恢复主窗口尺寸、位置及最大化状态，托盘负责首次显示。
#[rustfmt::skip]
pub(crate) fn window_state_plugin() -> TauriPlugin<Wry> {
    tauri_plugin_window_state::Builder::default()
        .with_denylist(&[crate::desktop_pet::PET_LABEL, crate::pet_fengmo_window::PET_FENGMO_LABEL])
        .with_state_flags(StateFlags::all() - StateFlags::VISIBLE).build()
}

/// 恢复已有主窗口和当前页面，不重建账号或计算器状态。
pub(crate) fn restore_main_window(app: &AppHandle) -> Result<(), String> {
    let main = app.get_webview_window("main").ok_or("工作台窗口不存在")?;
    if main.is_minimized().map_err(|error| error.to_string())? {
        main.unminimize().map_err(|error| error.to_string())?;
    }
    crate::window_appearance::enforce_main_window_bounds(&main);
    main.show().map_err(|error| error.to_string())?;
    main.set_focus().map_err(|error| error.to_string())
}

/// 恢复主窗口并发送指定页面切换事件，统一供桌宠各跳转命令复用。
fn open_main_page(app: &AppHandle, event: &str) -> Result<(), String> {
    restore_main_window(app)?;
    app.emit_to("main", event, ())
        .map_err(|error| error.to_string())
}

/// 恢复主窗口并切换到工作台导航（仅允许主窗口或桌崽窗口调用）。
#[rustfmt::skip]
#[tauri::command]
pub(crate) fn open_pet_workbench(caller: WebviewWindow, app: AppHandle) -> Result<(), String> {
    require_main_or_pet_window(&caller)?; open_main_page(&app, "open-workbench")
}

/// 恢复主窗口并切换到桌面式神图鉴管理页（仅允许主窗口或桌崽窗口调用）。
#[rustfmt::skip]
#[tauri::command]
pub(crate) fn open_pet_gallery(caller: WebviewWindow, app: AppHandle) -> Result<(), String> {
    require_main_or_pet_window(&caller)?; open_main_page(&app, "open-desktop-pet")
}

/// 恢复主窗口并切换到多开窗口配置页（仅允许主窗口或桌崽窗口调用）。
#[rustfmt::skip]
#[tauri::command]
pub(crate) fn open_pet_multi_launch(caller: WebviewWindow, app: AppHandle) -> Result<(), String> {
    require_main_or_pet_window(&caller)?; open_main_page(&app, "open-multi-launch")
}

/// 通知独立桌宠窗口刷新右键菜单自定义配置（仅允许主工作台窗口调用）。
#[rustfmt::skip]
#[tauri::command]
pub(crate) fn notify_pet_menu_config_changed(window: WebviewWindow, app: AppHandle) -> Result<(), String> {
    require_main_window(&window)?;
    let _ = app.emit_to(crate::desktop_pet::PET_LABEL, "pet-menu-config-changed", ());
    Ok(())
}

/// 静默委托主窗口执行首选多开方案启停或窗口置前（仅允许主窗口或桌崽窗口调用）。
#[rustfmt::skip]
#[tauri::command]
pub(crate) fn run_pet_preset_action(caller: WebviewWindow, app: AppHandle, action: String, preset_id: String) -> Result<(), String> {
    require_main_or_pet_window(&caller)?;
    let payload = validate_pet_preset_action(&action, &preset_id)?;
    let _ = app.get_webview_window("main").ok_or("工作台窗口不存在")?;
    app.emit_to("main", "pet-multi-preset-action", payload).map_err(|error| error.to_string())
}

/// 将主窗口多开执行状态回推给桌宠气泡（仅允许主工作台窗口调用）。
#[rustfmt::skip]
#[tauri::command]
pub(crate) fn notify_pet_preset_feedback(window: WebviewWindow, app: AppHandle, level: String, message: String) -> Result<(), String> {
    require_main_window(&window)?;
    let payload = validate_pet_preset_feedback(&level, &message)?;
    let _ = app.emit_to(crate::desktop_pet::PET_LABEL, "pet-multi-preset-feedback", payload);
    Ok(())
}

/// 仅在托盘入口已创建时隐藏主窗口（仅允许主工作台窗口调用）。
#[tauri::command]
pub(crate) fn minimize_to_tray(window: WebviewWindow, app: AppHandle) -> Result<(), String> {
    require_main_window(&window)?;
    if app.tray_by_id(crate::system_tray::TRAY_ID).is_none() {
        return Err("系统托盘尚未就绪，请稍后重试。".into());
    }
    app.get_webview_window("main")
        .ok_or("工作台窗口不存在")?
        .hide()
        .map_err(|error| format!("无法最小化到系统托盘：{error}"))
}

/// 执行应用级优雅退出：记录桌崽位置、冲刷尾随 L2 备份、销毁独立浮窗并停止后台守护线程。
pub(crate) fn exit_application(app: &AppHandle) {
    crate::pet_position::record_current_pet_position(app);
    crate::client_settings_backup::flush_pending_sync();
    crate::pet_fengmo_window::destroy_pet_fengmo(app);
    crate::multi::host::shutdown_windows(app);
    crate::multi::host::shutdown_audio(app);
    app.exit(0);
}

/// 退出整个应用（仅允许主窗口或桌崽窗口经 IPC 调用）。
#[rustfmt::skip]
#[tauri::command]
pub(crate) fn quit_pingan_pet(caller: WebviewWindow, app: AppHandle) -> Result<(), String> {
    require_main_or_pet_window(&caller)?;
    exit_application(&app);
    Ok(())
}

/// 处理主窗确认关闭、桌崽联动跟随与逢魔浮窗复用事件。
pub(crate) fn handle_window_event(window: &Window, event: &WindowEvent) {
    if window.label() == crate::pet_fengmo_window::PET_FENGMO_LABEL {
        match event {
            WindowEvent::CloseRequested { api, .. } => {
                api.prevent_close();
                let _ = window.hide();
            }
            WindowEvent::Moved(pos) => {
                crate::pet_fengmo_window::on_fengmo_moved(window.app_handle(), *pos);
            }
            _ => {}
        }
        return;
    }
    if window.label() == crate::desktop_pet::PET_LABEL {
        let app = window.app_handle();
        match event {
            WindowEvent::Moved(_) => crate::pet_fengmo_window::sync_follow_pet(app),
            WindowEvent::CloseRequested { .. } => {
                crate::pet_position::record_current_pet_position(app);
            }
            WindowEvent::Destroyed => crate::pet_fengmo_window::hide_on_pet_destroyed(app),
            _ => {}
        }
        return;
    }
    if window.label() == "main"
        && let WindowEvent::CloseRequested { api, .. } = event
    {
        api.prevent_close();
        if let Err(error) = window.emit_to("main", "main-close-requested", ()) {
            crate::diagnostics::backend_log::warn("ui", &format!("无法显示关闭选择：{error}"));
        }
    }
}

#[cfg(test)]
#[path = "app_windows_tests.rs"]
mod tests;
