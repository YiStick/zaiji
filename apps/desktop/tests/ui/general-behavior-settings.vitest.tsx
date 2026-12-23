// @vitest-environment jsdom
/** @file 验证设置页「跟随系统启动」开关（默认关闭）与「关闭主窗口时」偏好存储及交互。 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  closeBehaviorStorageKey,
  readCloseBehavior,
  resolveCloseBehavior,
  subscribeCloseBehavior,
  writeCloseBehavior,
} from '../../src/features/settings/close-behavior-store';
import { GeneralBehaviorSettings } from '../../src/features/settings/GeneralBehaviorSettings';
import { selectChoiceOption } from './ui-test-helpers';

const invokeMock = vi.hoisted(() => vi.fn());
vi.mock('@tauri-apps/api/core', () => ({ invoke: invokeMock }));

describe('常规系统行为设置（开机自启 + 关闭主窗口行为）', () => {
  beforeEach(() => {
    localStorage.clear();
    invokeMock.mockReset();
  });

  it('close-behavior-store 默认每次询问，非法值回退且支持跨窗订阅', () => {
    expect(readCloseBehavior()).toBe('ask');
    expect(resolveCloseBehavior(null)).toBe('ask');
    expect(resolveCloseBehavior('invalid')).toBe('ask');

    const listener = vi.fn();
    const unsub = subscribeCloseBehavior(listener);
    expect(writeCloseBehavior('minimize')).toBe(true);
    expect(localStorage.getItem(closeBehaviorStorageKey)).toBe('minimize');
    expect(readCloseBehavior()).toBe('minimize');
    expect(writeCloseBehavior('ask')).toBe(true);
    expect(localStorage.getItem(closeBehaviorStorageKey)).toBeNull();
    expect(listener).toHaveBeenCalledTimes(2);

    window.dispatchEvent(new StorageEvent('storage', { key: 'other' }));
    expect(listener).toHaveBeenCalledTimes(2);
    window.dispatchEvent(new StorageEvent('storage', { key: closeBehaviorStorageKey }));
    expect(listener).toHaveBeenCalledTimes(3);
    unsub();
  });

  it('开机自启默认关闭，可真实切换并在原生报错时保持原态并提示错误', async () => {
    invokeMock.mockResolvedValueOnce(false);
    render(<GeneralBehaviorSettings />);

    const toggle = screen.getByRole('switch');
    await waitFor(() => expect((toggle as HTMLButtonElement).disabled).toBe(false));
    expect(toggle.getAttribute('aria-checked')).toBe('false');

    invokeMock.mockResolvedValueOnce(true);
    fireEvent.click(toggle);
    await waitFor(() => expect(toggle.getAttribute('aria-checked')).toBe('true'));
    expect(invokeMock).toHaveBeenCalledWith('set_autostart_enabled', { enabled: true });

    invokeMock.mockRejectedValueOnce('注册表拒绝访问');
    fireEvent.click(toggle);
    expect((await screen.findByRole('alert')).textContent).toContain('注册表拒绝访问');
    expect(toggle.getAttribute('aria-checked')).toBe('true');

    selectChoiceOption('关闭主窗口行为', '完全退出客户端');
    expect(readCloseBehavior()).toBe('quit');
    expect(localStorage.getItem(closeBehaviorStorageKey)).toBe('quit');
  });
});
