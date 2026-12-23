/** @file 覆盖共享启动负载 Hook、版本日历 Hook、启动页配置与图鉴名录服务的边界分支。 */
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { refreshProfileCollectionIds } from '../../src/features/account-read/services/profile-collection-roster';
import {
  readStartupPagePreference,
  writeStartupPagePreference,
} from '../../src/features/settings/startup-page-store';
import { useVersionCalendar } from '../../src/features/workbench/hooks/useVersionCalendar';
import { useLaunchWorkload } from '../../src/shared/hooks/useLaunchWorkload';

/** mockInvoke 与 mockListen 模拟原生事件与查询，隔离外部桌面宿主。 */
const { mockInvoke, mockListen } = vi.hoisted(() => ({
  mockInvoke: vi.fn(),
  mockListen: vi.fn(),
}));
vi.mock('@tauri-apps/api/core', () => ({ invoke: mockInvoke }));
vi.mock('@tauri-apps/api/event', () => ({ listen: mockListen }));

afterEach(() => {
  localStorage.clear();
  Reflect.deleteProperty(window, '__TAURI_INTERNALS__');
  mockInvoke.mockReset();
  mockListen.mockReset();
  vi.restoreAllMocks();
});

describe('共享 Hook、图鉴名录与启动页存储边界分支', () => {
  it('useLaunchWorkload 覆盖无桥接空闲、原生事件更新、晚到卸载与异常回退分支', async () => {
    const { result: webResult } = renderHook(() => useLaunchWorkload());
    expect(webResult.current).toBe(false);

    let emitEvent: ((ev: { payload: unknown }) => void) | null = null;
    const unlisten = vi.fn();
    Object.defineProperty(window, '__TAURI_INTERNALS__', { configurable: true, value: {} });
    mockListen.mockImplementationOnce(
      async (_name: string, cb: (ev: { payload: unknown }) => void) => {
        emitEvent = cb;
        return unlisten;
      },
    );
    mockInvoke.mockResolvedValueOnce(true);

    const { result, unmount } = renderHook(() => useLaunchWorkload());
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(result.current).toBe(true);

    act(() => {
      emitEvent?.({ payload: false });
    });
    expect(result.current).toBe(false);
    unmount();
    expect(unlisten).toHaveBeenCalled();

    /** 卸载早于 listen 完成时自动调用迟到的 unlisten，且 listen 失败时安全吞掉异常。 */
    let resolveLate!: (fn: () => void) => void;
    const lateUnlisten = vi.fn();
    mockListen.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveLate = resolve;
        }),
    );
    const { unmount: unmountEarly } = renderHook(() => useLaunchWorkload());
    unmountEarly();
    await act(async () => {
      resolveLate(lateUnlisten);
      await Promise.resolve();
    });
    expect(lateUnlisten).toHaveBeenCalled();

    mockListen.mockRejectedValueOnce(new Error('bridge-fail'));
    renderHook(() => useLaunchWorkload());
    await act(async () => {
      await Promise.resolve();
    });
  });

  it('useVersionCalendar、startup-page-store 与 loadProfileCollectionIds 覆盖边界分支', async () => {
    const { result } = renderHook(() =>
      useVersionCalendar(
        [
          {
            id: 'a1',
            title: '测试活动',
            category: '版本活动',
            start: '2026-12-01',
            end: '2026-12-05',
            startTime: '2026-12-01 00:00',
            endTime: '2026-12-05 23:59',
          },
        ],
        '2026-12-01',
        Date.parse('2026-12-01T08:00:00+08:00'),
      ),
    );
    act(() => {
      result.current.setCategory('版本活动');
      result.current.selectActivity('a1');
      result.current.moveWeek(1);
      result.current.showVersion();
      result.current.focusToday();
    });
    expect(result.current.selectedId).toBe('a1');

    expect(writeStartupPagePreference('invalid-page' as never)).toBe(false);
    localStorage.setItem('zaiji-startup-page-v1', '{corrupt');
    expect(readStartupPagePreference()).toBe('auto');
    expect(writeStartupPagePreference('workbench')).toBe(true);
    expect(readStartupPagePreference()).toBe('workbench');
    expect(writeStartupPagePreference('auto')).toBe(true);

    /** 无 Tauri 时回退内置图鉴；开启 Tauri 且返回非法数据时触发校验兜底。 */
    const fallbackIds = await refreshProfileCollectionIds();
    expect(fallbackIds.size).toBeGreaterThan(0);

    Object.defineProperty(window, '__TAURI_INTERNALS__', { configurable: true, value: {} });
    mockInvoke.mockResolvedValueOnce({ invalid: true });
    const recoveredIds = await refreshProfileCollectionIds();
    expect(recoveredIds.size).toBeGreaterThan(0);
  });
});
