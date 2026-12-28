// 客户端后端入口、命令路由表注册与安全退出钩子。
#![cfg_attr(not(test), deny(clippy::unwrap_used))]
mod diagnostics;
mod multi;
mod official_banner;
mod pet;
mod reader;
use pet::*;
use reader::*;
mod app_setup;
mod app_windows;
mod autostart;
mod autostart_registry;
mod avatar_protocol;
mod client_settings;
mod client_settings_backup;
mod game_clients;
mod http_fetch;
mod legacy_data_migration;
mod lineup_export;
mod lineup_export_codec;
mod lineup_export_fs;
mod profile_collection_roster;
mod protocol_utils;
mod single_instance_win32;
mod snapshot_export;
mod system_tray;
mod updater;
mod win_security;
mod window_acl;
mod window_appearance;
mod workbench_notices;

#[cfg(test)]
mod batch4_hardening_tests;
#[cfg(test)]
mod batch4_network_tests;
#[cfg(test)]
mod batch6_lifecycle_tests;
#[cfg(test)]
mod batch6_security_tests;
use batch_reader::read_batch_players;
use desktop_pet::{get_desktop_pet_enabled, set_desktop_pet_enabled};
use live_reader::read_live_player;
pub use multi::host::audio_recovery_mode;
pub use updater::wait_for_parent_exit_if_requested;

/// 读取官方公开图鉴（仅允许主工作台窗口调用），返回非联动式神类型编号或同步失败原因。
#[tauri::command]
async fn fetch_profile_collection_roster(window: tauri::WebviewWindow) -> Result<Vec<u32>, String> {
    window_acl::require_main_window(&window)?;
    profile_collection_roster::fetch_official_collection_ids().await
}

/// 启动 Tauri 客户端并注册全部业务、诊断日志与绘卷同步命令。
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // 先完成旧版应用标识目录同卷原子迁移，再启用早期日志出口，避免提前创建 com.zaiji.desktop/logs 破坏整目录改名。
    legacy_data_migration::migrate_legacy_identifier_dirs();
    diagnostics::backend_log::install_early_sink();
    app_setup::configure_builder(tauri::Builder::default())
        .invoke_handler(tauri::generate_handler![
            client_settings::get_client_settings,
            client_settings::save_client_settings,
            diagnostics::append_client_logs,
            diagnostics::open_logs_directory,
            diagnostics::pick_diagnostic_export_path,
            diagnostics::export_diagnostic_bundle,
            official_banner::sync_official_banner,
            official_banner::list_official_banners,
            official_banner::set_active_official_banner,
            official_banner::remove_cached_banner,
            game_clients::scan::list_game_clients,
            fetch_profile_collection_roster,
            workbench_notices::fetch_workbench_notice,
            memory_probe::read_memory_probe,
            location_commands::desktop_location,
            location_geocode::search_location_place,
            read_live_player,
            read_batch_players,
            multi::commands_launch::launch_instance,
            multi::commands_launch::create_batch_instances,
            multi::commands_launch::cancel_batch_creation,
            multi::commands_launch::begin_launch_batch,
            multi::commands_launch::end_launch_batch,
            multi::commands_launch::launch_batch_diagnostics,
            multi::commands_launch::probe_netease_network,
            multi::commands_launch::validate_game_root,
            multi::commands_query::instance_status,
            multi::commands_query::get_launch_workload,
            multi::commands_recovery::get_recovery_summary,
            multi::commands_recovery::scan_claimable_processes,
            multi::commands_recovery::claim_processes,
            multi::commands_recovery::list_orphan_accounts,
            multi::commands_recovery::reattach_orphan_account,
            multi::commands_recovery::purge_orphan_account,
            multi::commands_startup::initialize_instance,
            multi::commands_startup::arrange_ready_instances,
            multi::commands_launch::force_close_instance,
            multi::commands_query::list_multi_accounts,
            multi::commands_account::save_multi_account,
            multi::commands_account::remove_multi_account,
            multi::commands_account::identify_multi_account,
            multi::commands_account::begin_multi_account_binding,
            multi::commands_audio_game::configure_audio,
            multi::commands_audio_game::audio_status,
            multi::commands_query::set_instance_title,
            multi::commands_window::instance_window_ready,
            multi::commands_window::wait_instance_window,
            multi::commands_window::list_instance_readiness,
            multi::commands_query::list_instance_geometries,
            multi::commands_window::close_instance,
            multi::commands_window::bring_instances_to_front,
            multi::commands_layout::arrange_instances,
            multi::commands_layout::resize_instance,
            multi::commands_window::configure_window_size_lock,
            multi::commands_window::configure_window_pure_mode,
            multi::commands_window::configure_window_aspect_16_9,
            multi::commands_audio_game::get_game_settings,
            multi::commands_audio_game::configure_game_settings,
            multi::commands_layout::get_layout_work_area,
            multi::commands_layout::list_layout_monitors,
            multi::commands_layout::move_instance,
            get_desktop_pet_enabled,
            set_desktop_pet_enabled,
            pet_startup_guard::take_pet_startup_notice,
            pet_character::get_desktop_pet_character,
            pet_character::set_desktop_pet_character,
            pet_render_precision::get_desktop_pet_render_precision,
            pet_render_precision::set_desktop_pet_render_precision,
            pet_position::get_desktop_pet_position,
            pet_position::set_desktop_pet_position_anchor,
            pet_position::set_desktop_pet_remember_position,
            pet_position::reset_desktop_pet_position,
            pet_model_store::list_installed_pet_models,
            pet_model_store::remove_pet_model,
            pet_model_staging::clear_pet_model_staging,
            pet_model_dir::get_pet_model_storage_dir,
            pet_model_dir::choose_pet_model_storage_dir,
            pet_model_dir::set_pet_model_storage_dir,
            pet_model_dev_import::import_dev_pet_models,
            pet_catalog_fetch::fetch_remote_pet_catalog,
            pet_model_download::download_pet_model,
            pet_model_download::cancel_pet_model_download,
            desktop_pet_drag::drag_desktop_pet,
            pet_pointer::get_pet_pointer,
            pet_pointer::set_pet_passthrough,
            pet_fengmo_window::open_pet_fengmo,
            pet_fengmo_window::close_pet_fengmo,
            pet_fengmo_window::set_pet_fengmo_expanded,
            pet_fengmo_window::get_pet_fengmo_follow,
            pet_fengmo_window::set_pet_fengmo_follow,
            app_windows::open_pet_workbench,
            app_windows::open_pet_gallery,
            app_windows::open_pet_multi_launch,
            app_windows::notify_pet_menu_config_changed,
            app_windows::run_pet_preset_action,
            app_windows::notify_pet_preset_feedback,
            app_windows::minimize_to_tray,
            app_windows::quit_pingan_pet,
            window_appearance::sync_main_window_appearance,
            autostart::get_autostart_enabled,
            autostart::set_autostart_enabled,
            lineup_export::get_lineup_export_dir,
            lineup_export::pick_lineup_export_dir,
            lineup_export::reset_lineup_export_dir,
            lineup_export::save_lineup_export_png,
            lineup_export::reveal_exported_file,
            snapshot_export::get_snapshot_export_dir,
            snapshot_export::pick_snapshot_export_dir,
            snapshot_export::reset_snapshot_export_dir,
            snapshot_export::save_snapshot_export_json,
            snapshot_export::reveal_exported_snapshot,
            updater::commands::get_app_version,
            updater::commands::check_app_update,
            updater::commands::download_and_apply_update,
            updater::commands::cancel_app_update,
            updater::commands::relaunch_after_update
        ])
        .build(tauri::generate_context!())
        .expect("启动客户端失败")
        .run(|app, event| {
            // 应用退出时冲刷挂起的尾随 L2 设置影子快照，恢复纯享窗口原生标题栏并停止音频后台线程。
            if let tauri::RunEvent::Exit = event {
                crate::client_settings_backup::flush_pending_sync();
                crate::multi::host::shutdown_windows(app);
                crate::multi::host::shutdown_audio(app);
            }
        });
}
