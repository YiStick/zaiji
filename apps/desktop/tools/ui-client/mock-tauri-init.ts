/** @file 注入无头浏览会话内存的只读模拟 Tauri 桥与本地存储初始化脚本。 */

/** 传递给浏览器 addInitScript 的序列化载荷契约。 */
export interface MockBridgeInitPayload {
  readonly archives: ReadonlyArray<Record<string, unknown>>;
  readonly multiAccounts: ReadonlyArray<Record<string, unknown>>;
  readonly multiConfigJson: string;
  readonly staticResponses: Readonly<Record<string, unknown>>;
}

/**
 * 在真实客户端页面脚本执行前注入只读 Tauri v2 IPC 模拟桥与初始本地存储。
 * 注意：本函数会被 Playwright 序列化到浏览器上下文执行，严禁引用外部闭包变量。
 * @param payload 脱敏样例档案、多开卡片与静态只读命令响应表。
 */
export function installMockTauriSession(payload: MockBridgeInitPayload): void {
  const w = window as unknown as Record<string, unknown>;
  const settingsValues: Record<string, string> = {
    'pinganchong-multi-v1': payload.multiConfigJson,
    'zaiji-primary-account-v1': '10017:200123456',
    'zaiji-startup-page-v1': 'workbench',
  };
  let callbackSeq = 1;
  const callbacks = new Map<number, (data: unknown) => void>();
  const petState = {
    enabled: false,
    character: 'shiranui',
    precision: 'balanced',
    position: { anchor: 'bottom-right', rememberLastPosition: true, lastPosition: null },
  };
  const gameSettings = {
    loginAnimation: false,
    hdFont: true,
    soulAttributeDetails: true,
  };
  let pureMode = false;
  let fixedRatio = false;
  let sizeLocked = false;

  const invokeMock = async (cmd: string, args: Record<string, unknown> = {}): Promise<unknown> => {
    if (Object.prototype.hasOwnProperty.call(payload.staticResponses, cmd)) {
      return payload.staticResponses[cmd];
    }
    switch (cmd) {
      case 'plugin:event|listen':
        return callbackSeq++;
      case 'get_client_settings':
        return { version: 1, values: { ...settingsValues } };
      case 'save_client_settings': {
        const next = args.settings as { values?: Record<string, string> } | undefined;
        if (next?.values) Object.assign(settingsValues, next.values);
        return null;
      }
      case 'list_multi_accounts':
        return payload.multiAccounts;
      case 'get_game_settings':
        return { ...gameSettings };
      case 'configure_game_settings':
        return {
          settings: args.settings ?? gameSettings,
          updatedInstances: 0,
          skippedRunningCount: 0,
        };
      case 'configure_window_pure_mode':
        if (typeof args.enabled === 'boolean') pureMode = args.enabled;
        return { enabled: pureMode, supported: true };
      case 'configure_window_aspect_16_9':
        if (typeof args.enabled === 'boolean') fixedRatio = args.enabled;
        return { enabled: fixedRatio };
      case 'configure_window_size_lock':
        if (typeof args.locked === 'boolean') sizeLocked = args.locked;
        return { locked: sizeLocked };
      case 'get_desktop_pet_enabled':
        return petState.enabled;
      case 'set_desktop_pet_enabled':
        petState.enabled = Boolean(args.enabled);
        return petState.enabled;
      case 'get_autostart_enabled':
        return false;
      case 'set_autostart_enabled':
        return Boolean(args.enabled);
      case 'get_desktop_pet_character':
        return petState.character;
      case 'set_desktop_pet_character':
        petState.character = String(args.character ?? 'shiranui');
        return petState.character;
      case 'get_desktop_pet_position':
      case 'reset_desktop_pet_position':
        return petState.position;
      case 'set_desktop_pet_position_anchor':
        petState.position = { ...petState.position, anchor: String(args.anchor ?? 'bottom-right') };
        return petState.position;
      case 'set_desktop_pet_remember_position':
        petState.position = { ...petState.position, rememberLastPosition: Boolean(args.remember) };
        return petState.position;
      case 'get_desktop_pet_render_precision':
        return petState.precision;
      case 'set_desktop_pet_render_precision':
        petState.precision = String(args.precision ?? 'balanced');
        return petState.precision;
      case 'instance_status': {
        const runningMap: Record<string, number> = {
          '22222222-2222-4222-8222-222222222201': 40001,
          '22222222-2222-4222-8222-222222222202': 40002,
        };
        const pid = typeof args.id === 'string' ? (runningMap[args.id] ?? null) : null;
        return { running: pid !== null, pid };
      }
      default:
        return null;
    }
  };

  w.__TAURI_INTERNALS__ = {
    invoke: invokeMock,
    transformCallback: (cb?: (data: unknown) => void) => {
      const id = callbackSeq++;
      if (cb) callbacks.set(id, cb);
      return id;
    },
    convertFileSrc: (filePath: string) => filePath,
    metadata: { currentWindow: { label: 'main' }, currentWebview: { label: 'main' } },
  };
  w.__TAURI_EVENT_PLUGIN_INTERNALS__ = {
    unregisterListener: (_event: string, eventId: number) => {
      callbacks.delete(eventId);
    },
  };

  try {
    localStorage.setItem('pinganchong-multi-v1', payload.multiConfigJson);
    localStorage.setItem('zaiji-primary-account-v1', '10017:200123456');
    localStorage.setItem('zaiji-startup-page-v1', 'workbench');
    localStorage.setItem('zaiji-lineup-view-mode-v1', 'studio');
  } catch {
    /* 忽略受限存储环境。 */
  }
}
