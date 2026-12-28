//! Tauri 启动状态托管、受限只读自定义协议挂载与冷启动恢复链配置。

use crate::{
    app_windows, avatar_protocol, client_settings, desktop_pet, multi, official_banner,
    pet_builtin_model, pet_catalog_fetch, pet_fengmo_window, pet_model_download_guard,
    pet_model_protocol, pet_startup_guard, reader_paths, system_tray, updater,
};
use tauri::Manager;

/// 挂载插件、全局托管状态、自定义协议（`petmodel` / `avatar` / `zaiji-banner`）及启动恢复钩子。
pub(crate) fn configure_builder(builder: tauri::Builder<tauri::Wry>) -> tauri::Builder<tauri::Wry> {
    builder
        .plugin(app_windows::single_instance_plugin())
        .plugin(tauri_plugin_dialog::init())
        .plugin(app_windows::window_state_plugin())
        .manage(desktop_pet::PetControl::default())
        .manage(pet_startup_guard::PetStartupNotice::default())
        .manage(pet_fengmo_window::FengmoPopupControl::default())
        .manage(pet_model_download_guard::PetDownloadState::default())
        .manage(pet_catalog_fetch::VerifiedPetCatalogState::default())
        .manage(updater::UpdaterState::default())
        .manage(client_settings::SettingsControl::default())
        .manage(multi::host::MultiHost::default())
        .register_asynchronous_uri_scheme_protocol("petmodel", pet_model_protocol::handle)
        .register_asynchronous_uri_scheme_protocol("avatar", avatar_protocol::handle)
        .register_asynchronous_uri_scheme_protocol(
            "zaiji-banner",
            official_banner::protocol::handle,
        )
        .setup(|app| {
            if let Ok(logs_dir) = crate::diagnostics::resolve_logs_dir(app.handle()) {
                crate::diagnostics::backend_log::init(logs_dir);
                crate::legacy_data_migration::flush_pending_warnings();
                crate::diagnostics::backend_log::info("ui", "桌面客户端后端初始化开始");
            }
            reader_paths::ReaderPaths::initialize(app.handle())?;
            if let Ok(exe) = std::env::current_exe()
                && let Some(install_dir) = exe.parent()
            {
                updater::cleanup_stale_backups(install_dir);
            }
            if let Ok(local_dir) = app.handle().path().app_local_data_dir() {
                updater::cleanup_stale_staging(&local_dir);
            }
            system_tray::setup(app)?;
            crate::autostart::prewarm_autostart_migration(app.handle());
            pet_builtin_model::seed_builtin_if_needed(app.handle());
            desktop_pet::reconcile_startup_state(app.handle());
            multi::host::initialize_and_restore(app.handle())?;

            // 后台异步执行每周三 07:00 官网首屏绘卷静默检查，绝不阻塞冷启动首屏。
            if let Ok(local_dir) = app.handle().path().app_local_data_dir() {
                let banners_dir = local_dir.join("banners");
                tauri::async_runtime::spawn(async move {
                    let _ =
                        official_banner::sync::sync_banner_with_fallback(&banners_dir, false).await;
                });
            }
            Ok(())
        })
        .on_window_event(app_windows::handle_window_event)
}
