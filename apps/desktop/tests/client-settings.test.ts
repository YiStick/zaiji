/** @file 验证独立设置恢复、缓存迁移、损坏保护与异步保存顺序，不读写实际配置。 */
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';

/** native 仅替换原生命令；实际序列化、队列和浏览器缓存保持真实。 */
const native = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: native.invoke }));

/** 合法但不含真实账号或目录的设置样本。 */
const key = 'pinganchong-multi-v1';
const original = JSON.stringify({
  root: 'saved-game',
  profiles: [{ id: '11111111-1111-4111-8111-111111111111' }],
});
const empty = JSON.stringify({ root: '', profiles: [] });

describe('独立本机设置文件', () => {
  beforeEach(() => {
    vi.resetModules();
    native.invoke.mockReset();
    localStorage.clear();
    vi.stubGlobal('__TAURI_INTERNALS__', {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('缓存被清空或写入默认值后，原生文件仍恢复原来的窗口配置', async () => {
    localStorage.setItem(key, empty);
    native.invoke.mockResolvedValueOnce({ version: 1, values: { [key]: original } });
    /** settings 使用本测试独立的模块状态。 */
    const settings = await import('../src/shared/preferences/client-settings');
    await settings.initializeClientSettings();
    expect(settings.readClientSetting(key)).toBe(original);
    settings.writeClientSetting(key, original);
    expect(native.invoke).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(key)).toBe(empty);
  });

  it('首次升级只迁移有效旧缓存，落盘完成后才允许组件读取', async () => {
    localStorage.setItem(key, original);
    native.invoke
      .mockResolvedValueOnce({ version: 1, values: {} })
      .mockResolvedValueOnce(undefined);
    const settings = await import('../src/shared/preferences/client-settings');
    await settings.initializeClientSettings();
    expect(native.invoke).toHaveBeenLastCalledWith('save_client_settings', {
      settings: { version: 1, values: { [key]: original } },
    });
    expect(settings.readClientSetting(key)).toBe(original);
  });

  it('旧缓存损坏时单键隔离清理，不迁移脏数据且不阻塞冷启动', async () => {
    localStorage.setItem(key, '{broken');
    localStorage.setItem('zaiji-close-behavior-v1', 'minimize');
    native.invoke
      .mockResolvedValueOnce({ version: 1, values: {} })
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce({ config_loss_guard: true });
    const settings = await import('../src/shared/preferences/client-settings');
    await expect(settings.initializeClientSettings()).resolves.toBeUndefined();
    expect(localStorage.getItem(key)).toBeNull();
    expect(settings.readClientSetting(key)).toBeNull();
    expect(settings.readClientSetting('zaiji-close-behavior-v1')).toBe('minimize');
    expect(settings.isConfigLossGuardActive()).toBe(true);
  });

  it('原生文件未知版本或读取错误时不写回，浏览器有效配置仍保留', async () => {
    localStorage.setItem(key, original);
    native.invoke.mockResolvedValueOnce({ version: 2, values: {} });
    const settings = await import('../src/shared/preferences/client-settings');
    await expect(settings.initializeClientSettings()).rejects.toThrow('版本无效');
    expect(native.invoke).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(key)).toBe(original);
  });

  it('连续修改顺序保存固定快照，缓存写入失败仍保留原生文件保存路径', async () => {
    native.invoke.mockResolvedValue({ version: 1, values: { [key]: original } });
    const settings = await import('../src/shared/preferences/client-settings');
    await settings.initializeClientSettings();
    /** complete 控制第一份快照，第二份必须等待，不能覆盖成较旧值。 */
    let complete = () => {};
    native.invoke.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          complete = resolve;
        }),
    );
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('缓存不可用');
    });
    settings.writeClientSetting(key, empty);
    await vi.waitFor(() => expect(native.invoke).toHaveBeenCalledTimes(2));
    settings.writeClientSetting(key, original);
    await Promise.resolve();
    expect(native.invoke).toHaveBeenCalledTimes(2);
    complete();
    await vi.waitFor(() => expect(native.invoke).toHaveBeenCalledTimes(3));
    expect(native.invoke.mock.calls[1]?.[1]).toEqual({
      settings: { version: 1, values: { [key]: empty } },
    });
    expect(native.invoke.mock.calls[2]?.[1]).toEqual({
      settings: { version: 1, values: { [key]: original } },
    });
  });

  it('保存失败通知界面，重试提交最新设置而非静默丢弃', async () => {
    native.invoke.mockResolvedValueOnce({ version: 1, values: { [key]: original } });
    const settings = await import('../src/shared/preferences/client-settings');
    await settings.initializeClientSettings();
    /** failed 观察明确错误；不输出实际配置内容。 */
    const failed = vi.fn();
    window.addEventListener(settings.clientSettingsErrorEvent, failed);
    native.invoke.mockRejectedValueOnce(new Error('保存失败'));
    settings.writeClientSetting(key, empty);
    await vi.waitFor(() => expect(failed).toHaveBeenCalledOnce());
    native.invoke.mockResolvedValueOnce(undefined);
    await settings.flushClientSettings();
    expect(native.invoke).toHaveBeenLastCalledWith('save_client_settings', {
      settings: { version: 1, values: { [key]: empty } },
    });
    window.removeEventListener(settings.clientSettingsErrorEvent, failed);
  });
});
