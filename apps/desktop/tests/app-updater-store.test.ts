/** @file 验证应用更新全局状态源：启动默认检查一次、StrictMode 防重复、手动报错与取消/重启流转。 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  APP_UPDATER_CONFIG_KEY,
  calcDeltaSavingsPercent,
  formatUpdateBytes,
  parseAppUpdateConfig,
  validateUpdateMirrorPrefix,
} from '../src/features/app-updater/model/update-types';
import {
  cancelAppUpdateInstall,
  checkForAppUpdate,
  confirmRelaunchAfterUpdate,
  getAppUpdateSnapshot,
  resetAppUpdateStoreForTest,
  startAppUpdateInstall,
  startStartupUpdateCheck,
  updateAppUpdaterConfig,
} from '../src/features/app-updater/store/app-update-store';

const tauriMocks = vi.hoisted(() => ({
  invoke: vi.fn(),
  lastChannel: null as { onmessage?: (event: unknown) => void } | null,
}));

vi.mock('@tauri-apps/api/core', () => ({
  invoke: (...args: unknown[]) => tauriMocks.invoke(...args),
  Channel: class {
    onmessage?: (event: unknown) => void;
    constructor() {
      tauriMocks.lastChannel = this;
    }
  },
}));

describe('应用增量更新全局状态源与纯函数边界', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    tauriMocks.invoke.mockReset();
    tauriMocks.lastChannel = null;
    resetAppUpdateStoreForTest();
    Object.defineProperty(window, '__TAURI_INTERNALS__', { value: {}, configurable: true });
  });

  afterEach(() => {
    vi.useRealTimers();
    Reflect.deleteProperty(window, '__TAURI_INTERNALS__');
  });

  it('启动默认延迟静默检查一次并免疫 StrictMode 双挂载，关闭开关后不再自动检查', async () => {
    tauriMocks.invoke.mockImplementation(async (cmd: string) => {
      if (cmd === 'get_app_version') return '0.1.0';
      if (cmd === 'check_app_update') {
        return {
          status: 'available',
          currentVersion: '0.1.0',
          latestVersion: '0.1.1',
          publishedAt: '2026-12-23T12:00:00Z',
          notes: '优化增量更新',
          releaseTag: 'v0.1.1',
          mode: 'delta',
          deltaBytes: 3 * 1024 * 1024,
          fullBytes: 120 * 1024 * 1024,
          fallbackReason: null,
          canAutoApply: true,
          message: null,
        };
      }
      return null;
    });

    // 模拟 StrictMode：第一次挂载立即清理，第二次挂载后只应触发一次检查。
    const cleanup1 = startStartupUpdateCheck();
    cleanup1();
    const cleanup2 = startStartupUpdateCheck();
    await vi.advanceTimersByTimeAsync(2600);
    cleanup2();

    const checkCalls = tauriMocks.invoke.mock.calls.filter((c) => c[0] === 'check_app_update');
    expect(checkCalls).toHaveLength(1);
    expect(getAppUpdateSnapshot().checkResult?.latestVersion).toBe('0.1.1');

    // 关闭自动检查开关后，重置会话再次启动不应触发自动检查。
    resetAppUpdateStoreForTest();
    tauriMocks.invoke.mockClear();
    localStorage.setItem(
      APP_UPDATER_CONFIG_KEY,
      JSON.stringify({ version: 1, autoCheckOnStartup: false, mirrorPrefix: '' }),
    );
    const cleanup3 = startStartupUpdateCheck();
    await vi.advanceTimersByTimeAsync(3000);
    cleanup3();
    expect(tauriMocks.invoke.mock.calls.filter((c) => c[0] === 'check_app_update')).toHaveLength(0);
  });

  it('启动检查失败静默吞错不弹窗，手动检查失败如实上报，下载进度/取消/重启正常流转', async () => {
    tauriMocks.invoke.mockRejectedValueOnce(new Error('network offline'));
    expect(await checkForAppUpdate('startup')).toBeNull();
    expect(getAppUpdateSnapshot().error).toBe('');

    tauriMocks.invoke.mockRejectedValueOnce(new Error('签名校验失败'));
    expect(await checkForAppUpdate('manual')).toBeNull();
    expect(getAppUpdateSnapshot().error).toContain('签名校验失败');

    expect(
      await updateAppUpdaterConfig({ autoCheckOnStartup: true, mirrorPrefix: 'http://bad' }),
    ).toBe(false);
    expect(getAppUpdateSnapshot().error).toContain('https://');
    expect(
      await updateAppUpdaterConfig({
        autoCheckOnStartup: true,
        mirrorPrefix: 'https://ghproxy.net/',
      }),
    ).toBe(true);

    tauriMocks.invoke.mockImplementationOnce(async () => {
      tauriMocks.lastChannel?.onmessage?.({
        stage: 'downloading',
        mode: 'delta',
        downloadedBytes: 1024 * 1024,
        totalBytes: 2 * 1024 * 1024,
        message: '正在下载增量补丁…',
      });
      return {
        appliedMode: 'delta',
        targetVersion: '0.1.1',
        needsRestart: true,
        launchedInstaller: false,
        message: '增量更新已就绪',
      };
    });
    expect(await startAppUpdateInstall(false)).toBe(true);
    expect(getAppUpdateSnapshot().applyResult?.needsRestart).toBe(true);
    expect(getAppUpdateSnapshot().progress?.downloadedBytes).toBe(1024 * 1024);

    tauriMocks.invoke.mockResolvedValueOnce(true);
    await cancelAppUpdateInstall();
    tauriMocks.invoke.mockResolvedValueOnce(undefined);
    await confirmRelaunchAfterUpdate();
    expect(tauriMocks.invoke).toHaveBeenCalledWith('relaunch_after_update');
  });

  it('纯函数校验镜像前缀、解析损坏配置、格式化体积与节省比例', () => {
    expect(validateUpdateMirrorPrefix('')).toBeNull();
    expect(validateUpdateMirrorPrefix('https://ghproxy.net/')).toBeNull();
    expect(validateUpdateMirrorPrefix('ftp://bad')).toBeTruthy();
    expect(parseAppUpdateConfig('{bad').autoCheckOnStartup).toBe(true);
    expect(formatUpdateBytes(null)).toBe('未知');
    expect(formatUpdateBytes(512)).toBe('512 B');
    expect(formatUpdateBytes(2048)).toBe('2.0 KB');
    expect(formatUpdateBytes(3 * 1024 * 1024)).toBe('3.00 MB');
    expect(calcDeltaSavingsPercent(3 * 1024 * 1024, 120 * 1024 * 1024)).toBe(98);
    expect(calcDeltaSavingsPercent(100, 50)).toBeNull();
  });
});
