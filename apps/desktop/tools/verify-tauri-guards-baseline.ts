/** @file Tauri 原生层三大物理静态门禁（窗口 ACL 全覆盖、UI 线程防死锁、AppData 目录原语）的分类白名单与存量单向递减基线。 */

/** Tauri 原生静态门禁基线配置（支持单测注入空基线做正向拦截断言）。 */
export interface TauriGuardsBaseline {
  /** 允许跨主窗口与辅助浮窗共享调用的低敏只读或统一日志汇命令白名单。 */
  readonly sharedReadonlyCommands: ReadonlySet<string>;
  /** 历史待收紧窗口 ACL 的豁免命令集合（全仓已清零收口至三层显式窗口 ACL，严禁新增）。 */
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

/** 历史待收紧窗口 ACL 的豁免命令集合（全仓已 100% 清零收口至显式三层窗口权限守卫，严禁回退）。 */
export const LEGACY_PENDING_ACL_COMMANDS: ReadonlySet<string> = new Set();

/** 存量非主线程同步阻塞 UI 窗口方法配额（全仓已清零收口至 `run_on_main_thread`，严禁回退）。 */
export const LEGACY_OFF_THREAD_WINDOW_SYNC_QUOTA: Readonly<Record<string, number>> = {};

/** 存量 `src-tauri/src` 裸 `create_dir_all` 配额（全仓已清零收口至安全目录原语，严禁回退）。 */
export const LEGACY_TAURI_CREATE_DIR_ALL_QUOTA: Readonly<Record<string, number>> = {};

/** 默认生效的 Tauri 原生静态门禁基线。 */
export const DEFAULT_TAURI_GUARDS_BASELINE: TauriGuardsBaseline = {
  sharedReadonlyCommands: SHARED_READONLY_TAURI_COMMANDS,
  legacyPendingAclCommands: LEGACY_PENDING_ACL_COMMANDS,
  legacyOffThreadWindowSyncQuota: LEGACY_OFF_THREAD_WINDOW_SYNC_QUOTA,
  legacyCreateDirAllQuota: LEGACY_TAURI_CREATE_DIR_ALL_QUOTA,
};
