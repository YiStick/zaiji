// 创建崽记系统托盘图标，提供恢复主窗口和完全退出入口。
use tauri::{
    App,
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
};

// 托盘唯一标识，供隐藏主窗口前检查恢复入口是否存在。
pub(crate) const TRAY_ID: &str = "pingan-pet-tray";

// app 为启动中的应用；托盘构建失败时终止启动，避免隐藏后失去入口。
pub(crate) fn setup(app: &mut App) -> Result<(), Box<dyn std::error::Error>> {
    // restore、quit 为右键菜单选项；menu 为它们所属的原生菜单。
    let restore = MenuItem::with_id(app, "restore-main", "打开崽记", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit-app", "完全退出", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&restore, &quit])?;
    // icon 沿用应用图标；缺失时明确报错，不能创建不可见的恢复入口。
    let icon = app.default_window_icon().ok_or("应用图标不存在")?.clone();
    TrayIconBuilder::with_id(TRAY_ID)
        .icon(icon)
        .tooltip("崽记 · 点击打开，右键显示菜单")
        .menu(&menu)
        .show_menu_on_left_click(false)
        // app 为当前应用，event 为用户选中的原生菜单项。
        .on_menu_event(|app, event| match event.id.as_ref() {
            "restore-main" => {
                if let Err(error) = crate::app_windows::restore_main_window(app) {
                    crate::diagnostics::backend_log::warn(
                        "ui",
                        &format!("无法恢复崽记窗口：{error}"),
                    );
                }
            }
            "quit-app" => crate::app_windows::quit_pingan_pet(app.clone()),
            _ => {}
        })
        // tray 为唯一托盘实例，event 用于识别左键释放，避免右键菜单触发恢复。
        .on_tray_icon_event(|tray, event| {
            if matches!(
                event,
                TrayIconEvent::Click {
                    button: MouseButton::Left,
                    button_state: MouseButtonState::Up,
                    ..
                }
            ) && let Err(error) = crate::app_windows::restore_main_window(tray.app_handle())
            {
                crate::diagnostics::backend_log::warn("ui", &format!("无法恢复崽记窗口：{error}"));
            }
        })
        .build(app)?;
    // 窗口尺寸和位置恢复后再显示，避免从托盘退出后下次启动仍隐藏。
    crate::app_windows::restore_main_window(app.handle())?;
    Ok(())
}
