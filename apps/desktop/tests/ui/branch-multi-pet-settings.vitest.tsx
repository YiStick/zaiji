/** @file 覆盖 useTheme 存储容错与跨窗同步以及 StartupPageSettings 保存失败分支。 */
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const selectPreferenceMock = vi.fn();
const useStartupPageMock = vi.fn();

vi.mock('../../src/features/settings/useStartupPage', () => ({
  useStartupPage: () => useStartupPageMock(),
}));

import { StartupPageSettings } from '../../src/features/settings/StartupPageSettings';
import { useTheme } from '../../src/features/settings/useTheme';

beforeEach(() => {
  localStorage.clear();
  selectPreferenceMock.mockReset().mockReturnValue(true);
  useStartupPageMock.mockReset().mockReturnValue({
    preference: 'auto',
    effectivePage: 'multi-launch',
    selectPreference: selectPreferenceMock,
  });
});

describe('useTheme 分支覆盖', () => {
  it('覆盖主题读写抛错回退与跨窗口 storage 事件筛选分支', () => {
    const getItemSpy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied');
    });
    const hook = renderHook(() => useTheme());
    expect(hook.result.current.theme).toBe('dream');
    getItemSpy.mockRestore();

    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'other-key', newValue: 'fox' }));
    });
    expect(hook.result.current.theme).toBe('dream');

    act(() => {
      window.dispatchEvent(
        new StorageEvent('storage', { key: 'yys-helper.theme', newValue: 'fox' }),
      );
    });
    expect(hook.result.current.theme).toBe('fox');

    const setItemSpy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    act(() => {
      hook.result.current.selectTheme('phoenix');
    });
    expect(hook.result.current.theme).toBe('phoenix');
    setItemSpy.mockRestore();
  });
});

describe('StartupPageSettings 分支覆盖', () => {
  it('覆盖未知生效页回退与保存失败告警分支', () => {
    useStartupPageMock.mockReturnValue({
      preference: 'workbench',
      effectivePage: 'unknown-page',
      selectPreference: selectPreferenceMock.mockReturnValue(false),
    });
    render(<StartupPageSettings />);
    fireEvent.click(screen.getByRole('button', { name: '恢复自动推荐' }));
    expect(screen.getByRole('alert').textContent).toBe('启动页设置保存失败，请稍后重试。');
  });
});
