/** @file 验证 client-settings 在桌面原生环境下的迁移、失败回滚、错误事件与删除清理。 */
import { waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const invokeMock = vi.hoisted(() => vi.fn());
vi.mock('@tauri-apps/api/core', () => ({ invoke: invokeMock }));

import {
  clientSettingsErrorEvent,
  flushClientSettings,
  initializeClientSettings,
  persistClientSetting,
  readClientSetting,
  removeClientSetting,
  writeClientSetting,
} from '../../src/shared/preferences/client-settings';

afterEach(() => {
  invokeMock.mockReset();
  localStorage.clear();
  Reflect.deleteProperty(window, '__TAURI_INTERNALS__');
});

describe('client-settings 原生持久化边界', () => {
  it('完成旧缓存迁移、异步保存失败派发错误事件、persist 失败回滚及删除白名单校验', async () => {
    Object.defineProperty(window, '__TAURI_INTERNALS__', { value: {}, configurable: true });
    localStorage.setItem('zaiji-startup-page-v1', 'workbench');
    invokeMock.mockResolvedValueOnce({ version: 1, values: {} }).mockResolvedValueOnce(undefined);
    await initializeClientSettings();
    expect(readClientSetting('zaiji-startup-page-v1')).toBe('workbench');

    const onSaveError = vi.fn();
    window.addEventListener(clientSettingsErrorEvent, onSaveError);
    invokeMock.mockRejectedValueOnce(new Error('disk full'));
    writeClientSetting('pinganchong-layout-monitor', 'M1');
    await waitFor(() => expect(onSaveError).toHaveBeenCalledTimes(1));
    window.removeEventListener(clientSettingsErrorEvent, onSaveError);

    invokeMock.mockRejectedValueOnce(new Error('persist fail'));
    await expect(persistClientSetting('zaiji-startup-page-v1', 'settings')).rejects.toThrow(
      'persist fail',
    );
    expect(readClientSetting('zaiji-startup-page-v1')).toBe('workbench');

    invokeMock.mockResolvedValue(undefined);
    removeClientSetting('pinganchong-layout-monitor');
    await flushClientSettings();
    expect(readClientSetting('pinganchong-layout-monitor')).toBeNull();
    expect(() => removeClientSetting('not-in-whitelist')).toThrow('名称或长度无效');
  });
});
