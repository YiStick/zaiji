/** @file 只读模拟 Tauri IPC 静态响应表（零游戏进程接触、零真实磁盘访问）。 */

/** 构造只读模拟 Tauri 命令的静态响应映射表。 */
export function createStaticIpcResponses(): Readonly<Record<string, unknown>> {
  const builtinBanner = {
    activeId: 'builtin-courtyard-v1',
    items: [
      {
        id: 'builtin-courtyard-v1',
        title: '平安月夜庭院（内置保底）',
        fetchedAt: '2026-01-01',
        builtin: true,
      },
    ],
  };
  return {
    'plugin:event|unlisten': null,
    'plugin:event|emit': null,
    append_client_logs: null,
    notify_pet_menu_config_changed: null,
    notify_pet_preset_feedback: null,
    take_pet_startup_notice: null,
    fetch_workbench_notice: '',
    fetch_profile_collection_roster: [],
    list_game_clients: [
      { pid: 40001, window_title: '阴阳师 - 朝月主号（只读样例）' },
      { pid: 40002, window_title: '阴阳师 - 晴川副号（只读样例）' },
    ],
    list_layout_monitors: [
      {
        id: '\\\\.\\DISPLAY1',
        primary: true,
        screen_left: 0,
        screen_top: 0,
        screen_width: 1920,
        screen_height: 1080,
        left: 0,
        top: 0,
        width: 1920,
        height: 1040,
        dpi: 96,
      },
    ],
    get_launch_workload: { active: false, count: 0 },
    list_official_banners: builtinBanner,
    sync_official_banner: builtinBanner,
    set_active_official_banner: builtinBanner,
    remove_cached_banner: builtinBanner,
    list_installed_pet_models: [
      {
        id: 'shiranui',
        version: '1.0.0',
        sizeBytes: 1024000,
        sha256: '0'.repeat(64),
        source: 'audit-mock',
        installedAt: '2026-12-07T00:00:00.000Z',
      },
    ],
    get_pet_model_storage_dir: {
      currentDir: 'C:\\MockData\\pets',
      defaultDir: 'C:\\MockData\\pets',
      isCustom: false,
    },
    get_lineup_export_dir: 'C:\\MockData\\exports',
    list_instance_geometries: [
      {
        id: '22222222-2222-4222-8222-222222222201',
        monitor_id: '\\\\.\\DISPLAY1',
        left: 0,
        top: 0,
        width: 976,
        height: 579,
        client_width: 960,
        client_height: 540,
        border_left: 8,
        border_right: 8,
        border_top: 0,
        border_bottom: 8,
        maximized: false,
      },
      {
        id: '22222222-2222-4222-8222-222222222202',
        monitor_id: '\\\\.\\DISPLAY1',
        left: 960,
        top: 0,
        width: 976,
        height: 579,
        client_width: 960,
        client_height: 540,
        border_left: 8,
        border_right: 8,
        border_top: 0,
        border_bottom: 8,
        maximized: false,
      },
    ],
    list_instance_readiness: [],
    probe_netease_network: { ok: true, latencyMs: 18, message: '只读门禁模拟连通' },
    validate_game_root: true,
  };
}
