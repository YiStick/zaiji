/** @file 验证等待实际落盘的设置提交，原生失败时不能让新评分配置提前生效。 */
import { beforeEach, afterEach, expect, it, vi } from 'vitest';

/** 原生命令由测试控制，设置队列、校验与回退使用真实实现。 */
const native = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: native.invoke }));
/** 匿名合法评分结构；完整用途校验由功能层负责。 */
const key = 'zaiji-soul-scoring-v1';
const previous = JSON.stringify({ version: 1, name: '原配置' });
const next = JSON.stringify({ version: 1, name: '新配置' });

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

it('文件保存完成前不更新缓存，成功后可从独立文件内容恢复', async () => {
  native.invoke.mockResolvedValueOnce({ version: 1, values: { [key]: previous } });
  const settings = await import('../src/shared/preferences/client-settings');
  await settings.initializeClientSettings();
  localStorage.setItem(key, previous);
  /** finish 控制文件写入，settled 检查调用方确实等待。 */
  let finish = () => {};
  let settled = false;
  native.invoke.mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  const pending = settings.persistClientSetting(key, next).then(() => {
    settled = true;
  });
  await vi.waitFor(() => expect(native.invoke).toHaveBeenCalledTimes(2));
  expect(settled).toBe(false);
  expect(localStorage.getItem(key)).toBe(previous);
  expect(native.invoke).toHaveBeenLastCalledWith('save_client_settings', {
    settings: { version: 1, values: { [key]: next } },
  });
  finish();
  await pending;
  expect(localStorage.getItem(key)).toBe(next);
});

it('保存失败恢复旧生效值和缓存，后续重试仍可成功', async () => {
  native.invoke.mockResolvedValueOnce({ version: 1, values: { [key]: previous } });
  const settings = await import('../src/shared/preferences/client-settings');
  await settings.initializeClientSettings();
  localStorage.setItem(key, previous);
  native.invoke.mockRejectedValueOnce(new Error('磁盘写入失败'));
  await expect(settings.persistClientSetting(key, next)).rejects.toThrow('磁盘写入失败');
  expect(settings.readClientSetting(key)).toBe(previous);
  expect(localStorage.getItem(key)).toBe(previous);
  native.invoke.mockResolvedValueOnce(undefined);
  await settings.persistClientSetting(key, next);
  expect(settings.readClientSetting(key)).toBe(next);
});

it('首次保存失败移除未提交值，原生成功后缓存失败仍算文件已保存', async () => {
  native.invoke.mockResolvedValueOnce({ version: 1, values: {} });
  const settings = await import('../src/shared/preferences/client-settings');
  await settings.initializeClientSettings();
  native.invoke.mockRejectedValueOnce(new Error('写入失败'));
  await expect(settings.persistClientSetting(key, next)).rejects.toThrow();
  expect(settings.readClientSetting(key)).toBeNull();
  native.invoke.mockResolvedValueOnce(undefined);
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('缓存不可用');
  });
  await expect(settings.persistClientSetting(key, next)).resolves.toBeUndefined();
  expect(settings.readClientSetting(key)).toBe(next);
});
