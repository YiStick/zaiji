/** @file 验证画面弹框和固定窗口尺寸命令，不调用实际桌面后端。 */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { WindowPreferences } from '../../src/features/multi-launch/components/WindowPreferences';
import { waitForDialogClosed } from './ui-test-helpers';

/** 模拟设置保存与音量查询，禁止访问本机窗口。 */
const bridge = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: bridge.invoke }));
afterEach(() => vi.unstubAllGlobals());

it('从顶部弹框锁定尺寸，关闭后再打开仍显示已保存的状态', async () => {
  vi.stubGlobal('__TAURI_INTERNALS__', {});
  /** 模拟原生已持久化的锁定状态，关闭重开后重新读取。 */
  let savedLocked = false;
  bridge.invoke.mockImplementation(async (command: string, args: { locked?: boolean | null }) => {
    if (command !== 'configure_window_size_lock') return { error: null };
    if (typeof args.locked === 'boolean') savedLocked = args.locked;
    return { locked: savedLocked, error: null };
  });
  render(<WindowPreferences fixedRatio highDpi onRatio={vi.fn()} onHighDpi={vi.fn()} active />);
  /** entry 定位顶部设置，dialog 只在打开时进入可访问树。 */
  const entry = screen.getByRole('button', { name: '声音与画面设置' });
  expect(screen.queryByRole('dialog', { name: '声音与画面设置' })).toBeNull();
  fireEvent.click(entry);
  const preferences = within(screen.getByRole('dialog', { name: '声音与画面设置' }));
  /** lock 初次读到原生偏好之后才允许修改。 */
  const lock = preferences.getByRole('checkbox', { name: '固定窗口尺寸' }) as HTMLInputElement;
  await waitFor(() => expect(lock.disabled).toBe(false));
  fireEvent.click(lock);
  await waitFor(() => expect(lock.checked).toBe(true));
  expect(bridge.invoke).toHaveBeenCalledWith('configure_window_size_lock', { locked: true });
  fireEvent.click(preferences.getByRole('button', { name: '关闭' }));
  await waitForDialogClosed('dialog', '声音与画面设置');
  fireEvent.click(entry);
  const reopened = within(screen.getByRole('dialog', { name: '声音与画面设置' }));
  await waitFor(() =>
    expect(
      (reopened.getByRole('checkbox', { name: '固定窗口尺寸' }) as HTMLInputElement).checked,
    ).toBe(true),
  );
});
