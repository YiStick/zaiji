/** @file 验证后端触发 config_loss_guard 时前端禁止生成默认双窗并阻止自动写盘覆盖。 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const native = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: native.invoke }));

/** 构造最小合法冷启动恢复摘要，便于切换 config_loss_guard 场景。 */
function makeSummary(guard: boolean) {
  return {
    config_loss_guard: guard,
    restored_from_previous: [],
    restored_from_snapshot: false,
    auto_claimed_windows: [],
    pending_claim_accounts: [],
    orphan_account_ids: guard ? ['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'] : [],
    access_denied_pids: [],
    conflicts: [],
    error: null,
  };
}

describe('配置异常丢失防覆盖守卫', () => {
  beforeEach(() => {
    vi.resetModules();
    native.invoke.mockReset();
    localStorage.clear();
    vi.stubGlobal('__TAURI_INTERNALS__', {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it('config_loss_guard 为 true 且配置缺失时返回空窗口列表，不生成默认双窗也不落盘覆盖', async () => {
    native.invoke.mockImplementation(async (command: string) => {
      if (command === 'get_client_settings') return { version: 1, values: {} };
      if (command === 'get_recovery_summary') return makeSummary(true);
      return undefined;
    });

    const settings = await import('../../src/shared/preferences/client-settings');
    const windowConfig = await import('../../src/features/multi-launch/services/window-config');
    const presetStore = await import('../../src/features/multi-launch/services/preset-store');

    await settings.initializeClientSettings();
    expect(settings.isConfigLossGuardActive()).toBe(true);
    expect(windowConfig.loadWindowConfig()).toEqual({ root: '', profiles: [] });
    expect(presetStore.readPresetsStore().presets[0]?.profiles).toEqual([]);
    expect(native.invoke).not.toHaveBeenCalledWith('save_client_settings', expect.anything());
  });

  it('正常首次使用（config_loss_guard 为 false）时仍预置 2 个默认窗口', async () => {
    native.invoke.mockImplementation(async (command: string) => {
      if (command === 'get_client_settings') return { version: 1, values: {} };
      if (command === 'get_recovery_summary') return makeSummary(false);
      return undefined;
    });

    const settings = await import('../../src/shared/preferences/client-settings');
    const windowConfig = await import('../../src/features/multi-launch/services/window-config');

    await settings.initializeClientSettings();
    expect(settings.isConfigLossGuardActive()).toBe(false);
    expect(windowConfig.loadWindowConfig().profiles).toHaveLength(2);
  });
});
