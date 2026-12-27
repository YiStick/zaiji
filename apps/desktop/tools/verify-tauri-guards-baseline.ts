/** @file Tauri 原生层三大物理静态门禁（窗口 ACL 全覆盖、UI 线程防死锁、AppData 目录原语）的分类白名单与存量单向递减基线。 */

/** Tauri 原生静态门禁基线配置（支持单测注入空基线做正向拦截断言）。 */
export interface TauriGuardsBaseline {
  /** 允许跨主窗口与辅助浮窗共享调用的低敏只读或统一日志汇命令白名单。 */
  readonly sharedReadonlyCommands: ReadonlySet<string>;
  /** 存量待在 PR-11 收紧精确窗口 ACL 的历史命令冻结集合（严禁新增，只许递减至空）。 */
  readonly legacyPendingAclCommands: ReadonlySet<string>;
  /** 存量非主线程同步调用 WebviewWindow UI 方法的文件配额（严禁新增，PR-11 清零）。 */
  readonly legacyOffThreadWindowSyncQuota: Readonly<Record<string, number>>;
  /** 存量 `src-tauri/src` 业务模块直接调用 `create_dir_all` 的单文件配额（严禁新增）。 */
  readonly legacyCreateDirAllQuota: Readonly<Record<string, number>>;
}

/** 经安全审计确需跨窗口共享的只读查询与统一结构化日志落盘命令白名单。 */
export const SHARED_READONLY_TAURI_COMMANDS: ReadonlySet<string> = new Set([
  'append_client_logs',
  'get_app_version',
  'get_client_settings',
  'get_desktop_pet_character',
  'get_desktop_pet_enabled',
  'get_desktop_pet_position',
  'get_desktop_pet_render_precision',
  'get_launch_workload',
  'get_pet_fengmo_follow',
  'get_pet_model_storage_dir',
  'list_installed_pet_models',
]);

/** 存量待在 PR-11 补齐三档精确窗口 ACL 的历史命令冻结清单（新增任何未授权命令立即阻断）。 */
export const LEGACY_PENDING_ACL_COMMANDS: ReadonlySet<string> = new Set([
  'audio_status',
  'bring_instances_to_front',
  'close_pet_fengmo',
  'fetch_profile_collection_roster',
  'fetch_remote_pet_catalog',
  'fetch_workbench_notice',
  'get_autostart_enabled',
  'get_game_settings',
  'get_layout_work_area',
  'get_lineup_export_dir',
  'get_recovery_summary',
  'get_snapshot_export_dir',
  'instance_status',
  'instance_window_ready',
  'launch_batch_diagnostics',
  'list_game_clients',
  'list_instance_geometries',
  'list_instance_readiness',
  'list_layout_monitors',
  'list_multi_accounts',
  'list_official_banners',
  'minimize_to_tray',
  'notify_pet_menu_config_changed',
  'notify_pet_preset_feedback',
  'open_pet_fengmo',
  'open_pet_gallery',
  'open_pet_multi_launch',
  'open_pet_workbench',
  'probe_netease_network',
  'quit_pingan_pet',
  'reset_desktop_pet_position',
  'run_pet_preset_action',
  'set_desktop_pet_character',
  'set_desktop_pet_enabled',
  'set_desktop_pet_position_anchor',
  'set_desktop_pet_remember_position',
  'set_desktop_pet_render_precision',
  'set_pet_fengmo_expanded',
  'set_pet_fengmo_follow',
  'sync_main_window_appearance',
  'sync_official_banner',
  'take_pet_startup_notice',
  'validate_game_root',
  'wait_instance_window',
]);

/** 存量非主线程同步阻塞 UI 窗口方法配额（`H-11` 修复后归零）。 */
export const LEGACY_OFF_THREAD_WINDOW_SYNC_QUOTA: Readonly<Record<string, number>> = {
  'apps/desktop/src-tauri/src/multi/host.rs': 3,
};

/** 存量 `src-tauri/src` 裸 `create_dir_all` 配额（`win_security.rs` 为受控安全原语定义本身，豁免统计）。 */
export const LEGACY_TAURI_CREATE_DIR_ALL_QUOTA: Readonly<Record<string, number>> = {
  'apps/desktop/src-tauri/src/client_settings.rs': 1,
  'apps/desktop/src-tauri/src/diagnostics/bundle_export.rs': 1,
  'apps/desktop/src-tauri/src/diagnostics/dest_guard.rs': 1,
  'apps/desktop/src-tauri/src/legacy_data_migration.rs': 1,
  'apps/desktop/src-tauri/src/lineup_export_fs.rs': 2,
  'apps/desktop/src-tauri/src/official_banner/manifest.rs': 1,
  'apps/desktop/src-tauri/src/official_banner/sync.rs': 1,
  'apps/desktop/src-tauri/src/pet/pet_builtin_model.rs': 4,
  'apps/desktop/src-tauri/src/pet/pet_character.rs': 1,
  'apps/desktop/src-tauri/src/pet/pet_model_archive.rs': 3,
  'apps/desktop/src-tauri/src/pet/pet_model_dev_import.rs': 3,
  'apps/desktop/src-tauri/src/pet/pet_model_dir.rs': 1,
  'apps/desktop/src-tauri/src/pet/pet_model_download.rs': 1,
  'apps/desktop/src-tauri/src/pet/pet_model_migrate.rs': 1,
  'apps/desktop/src-tauri/src/pet/pet_model_path_check.rs': 1,
  'apps/desktop/src-tauri/src/pet/pet_model_store.rs': 2,
  'apps/desktop/src-tauri/src/pet/pet_position_store.rs': 1,
  'apps/desktop/src-tauri/src/pet/pet_render_precision.rs': 1,
  'apps/desktop/src-tauri/src/pet/pet_startup_guard.rs': 1,
  'apps/desktop/src-tauri/src/reader/avatar_cache.rs': 1,
  'apps/desktop/src-tauri/src/reader/reader_cleanup.rs': 1,
  'apps/desktop/src-tauri/src/snapshot_export_io.rs': 1,
  'apps/desktop/src-tauri/src/updater/apply.rs': 5,
  'apps/desktop/src-tauri/src/updater/install_swap.rs': 3,
};

/** 默认生效的 Tauri 原生静态门禁基线。 */
export const DEFAULT_TAURI_GUARDS_BASELINE: TauriGuardsBaseline = {
  sharedReadonlyCommands: SHARED_READONLY_TAURI_COMMANDS,
  legacyPendingAclCommands: LEGACY_PENDING_ACL_COMMANDS,
  legacyOffThreadWindowSyncQuota: LEGACY_OFF_THREAD_WINDOW_SYNC_QUOTA,
  legacyCreateDirAllQuota: LEGACY_TAURI_CREATE_DIR_ALL_QUOTA,
};
