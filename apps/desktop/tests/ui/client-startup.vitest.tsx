/** @file 验证设置读取失败时不挂载自动保存页面，以及明确的读取和落盘重试。 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { useEffect } from 'react';
import { ClientStartup } from '../../src/app/components/ClientStartup';

/** storage 隔离文件边界，childWrite 模拟旧页面挂载即保存默认值的副作用。 */
const storage = vi.hoisted(() => ({ initialize: vi.fn(), flush: vi.fn(), childWrite: vi.fn() }));
vi.mock('../../src/shared/preferences/client-settings', () => ({
  initializeClientSettings: storage.initialize,
  flushClientSettings: storage.flush,
  clientSettingsErrorEvent: 'settings-test-error',
}));

/** 模拟会自动保存的配置页面。@returns 已挂载页面。 */
function SettingsPage() {
  useEffect(() => {
    storage.childWrite();
  }, []);
  return <p>配置页面</p>;
}

beforeEach(() => vi.resetAllMocks());

it('恢复前和读取失败后都不挂载配置页面，重试成功后才允许保存', async () => {
  storage.initialize.mockRejectedValueOnce(new Error('文件损坏')).mockResolvedValueOnce(undefined);
  render(
    <ClientStartup>
      <SettingsPage />
    </ClientStartup>,
  );
  expect(storage.childWrite).not.toHaveBeenCalled();
  expect((await screen.findByRole('alert')).textContent).toContain('原配置已保留');
  expect(storage.childWrite).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: '重试' }));
  await screen.findByText('配置页面');
  await waitFor(() => expect(storage.childWrite).toHaveBeenCalledOnce());
});

it('运行中的保存失败保持页面可用，用户重试成功后撤下错误', async () => {
  storage.initialize.mockResolvedValue(undefined);
  storage.flush.mockResolvedValue(undefined);
  render(
    <ClientStartup>
      <SettingsPage />
    </ClientStartup>,
  );
  await screen.findByText('配置页面');
  act(() => {
    window.dispatchEvent(new Event('settings-test-error'));
  });
  expect(screen.getByRole('alert').textContent).toContain('设置保存失败');
  fireEvent.click(screen.getByRole('button', { name: '重试保存' }));
  await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  expect(screen.getByText('配置页面')).toBeDefined();
});
