// @vitest-environment jsdom
/** @file 验证 PR-12C（M-23）：虚拟定位切页在途单飞衔接、冷启动与未应用窗零误报覆盖、换号清理，以及 LBS 与搜索框双向世代防覆盖。 */
import { createElement } from 'react';
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LbsEventsBar } from '../src/features/virtual-location/LbsEventsBar';
import { bumpLocationSelectionEpoch } from '../src/features/virtual-location/location-service';
import { usePlaceSearch } from '../src/features/virtual-location/usePlaceSearch';
import { useVirtualLocation } from '../src/features/virtual-location/useVirtualLocation';
import { simulateColdRestart } from './helpers/simulate-cold-restart';

const mocks = vi.hoisted(() => ({
  invoke: vi.fn(),
  searchPlace: vi.fn(),
  noticeState: {
    checkedAt: null as number | null,
    phase: 'idle' as const,
    notices: [
      {
        title: '2026-11-25 维护公告',
        url: 'https://yys.163.com/news/update/2026-11-25.html',
        published: '2026-11-25',
        maintenance: '2026-11-25',
        activities: [],
        lbsEvents: [
          {
            title: '现世快闪',
            start: '2026-01-01',
            end: '2099-12-31',
            locations: ['慢速远程地标', '上海新国际博览中心'],
          },
        ],
      },
    ],
  },
}));

vi.mock('@tauri-apps/api/core', () => ({ invoke: mocks.invoke, isTauri: () => true }));
vi.mock('../src/features/workbench/official-notices', () => ({
  canFetchOfficialNotices: () => true,
  officialNoticeStore: {
    subscribe: () => () => undefined,
    getSnapshot: () => mocks.noticeState,
    refresh: vi.fn(async () => undefined),
  },
}));
vi.mock('../src/features/virtual-location/location-search', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../src/features/virtual-location/location-search')>();
  return { ...actual, searchPlace: (q: string) => mocks.searchPlace(q) };
});

describe('PR-12C M-23 虚拟定位跨层状态恢复与跨控件慢解析防覆盖回归', () => {
  beforeEach(() => {
    localStorage.clear();
    mocks.invoke.mockReset();
    mocks.searchPlace.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    document.body.replaceChildren();
  });

  it('切页在途单飞衔接不撞锁、冷启动与未应用窗零假覆盖警告、换号清理旧坐标，且 LBS 与搜索框双向世代防覆盖', async () => {
    let flightLocked = false;
    let releaseFirstProbe: (() => void) | undefined;
    let firstBlocked = true;
    let hasSessionBaseline = true;
    let mode: 'normal' | 'overwritten' | 'changed' = 'normal';

    mocks.invoke.mockImplementation(
      async (cmd: string, args?: { request?: { pid: number; action: string } }) => {
        if (cmd === 'list_game_clients') {
          return [
            { pid: 501, window_title: '主号' },
            { pid: 502, window_title: '未改窗' },
          ];
        }
        if (cmd === 'desktop_location') {
          if (flightLocked) throw new Error('已有定位操作正在进行，请稍候。');
          flightLocked = true;
          try {
            if (firstBlocked) {
              firstBlocked = false;
              await new Promise<void>((res) => void (releaseFirstProbe = res));
            }
            const pid = args?.request?.pid ?? 0;
            if (pid === 502) return { status: 'ok', applied: false, matches: false };
            if (mode === 'changed') return { status: 'character-changed', applied: false };
            return {
              status: 'ok',
              applied: true,
              ...(hasSessionBaseline ? { matches: mode !== 'overwritten' } : {}),
              current: { win32_pos: { kind: 'tuple', values: [121.4737, 31.2304] } },
            };
          } finally {
            flightLocked = false;
          }
        }
        return null;
      },
    );

    const mountA = renderHook(() => useVirtualLocation());
    await waitFor(() => expect(releaseFirstProbe).toBeTypeOf('function'));
    mountA.unmount();
    const mountB = renderHook(() => useVirtualLocation());
    releaseFirstProbe?.();
    await waitFor(() => expect(mountB.result.current.applied[501]).toBe(true));
    expect(mountB.result.current.applied[502]).toBe(false);
    expect(mountB.result.current.results[501]).toBeUndefined();
    expect(mountB.result.current.results[502]).toBeUndefined();

    mode = 'overwritten';
    await act(async () => void (await mountB.result.current.refreshAll()));
    expect(mountB.result.current.results[501]?.text).toMatch(/覆盖/);
    mode = 'changed';
    await act(async () => void (await mountB.result.current.refreshAll()));
    expect(mountB.result.current.applied[501]).toBe(false);
    expect(mountB.result.current.current[501]).toBeUndefined();
    expect(mountB.result.current.results[501]?.text).toMatch(/切换过角色/);
    mode = 'normal';
    await act(async () => void (await mountB.result.current.refreshAll()));
    expect(mountB.result.current.results[501]).toBeUndefined();
    mountB.unmount();

    await simulateColdRestart();
    hasSessionBaseline = false;
    mode = 'normal';
    const mountCold = renderHook(() => useVirtualLocation());
    await waitFor(() => expect(mountCold.result.current.applied[501]).toBe(true));
    expect(mountCold.result.current.results[501]).toBeUndefined();
    mountCold.unmount();

    let resolveSlow!: (v: { name: string; lat: number; lng: number }) => void;
    mocks.searchPlace.mockImplementation(() => new Promise((res) => void (resolveSlow = res)));
    const onSelectPlace = vi.fn();
    const bar = render(createElement(LbsEventsBar, { onSelectPlace, onFallbackQuery: vi.fn() }));
    fireEvent.click(screen.getByRole('button', { name: '慢速远程地标' }));
    const builtinVenueBtn = screen.getByRole('button', {
      name: '上海新国际博览中心',
    }) as HTMLButtonElement;
    expect(builtinVenueBtn.disabled).toBe(false);
    fireEvent.click(builtinVenueBtn);
    expect(onSelectPlace).toHaveBeenCalledTimes(1);
    await act(async () => void resolveSlow({ name: '慢速远程地标', lat: 20, lng: 110 }));
    expect(onSelectPlace).toHaveBeenCalledTimes(1);

    localStorage.clear();
    let resolveLbsA!: (v: { name: string; lat: number; lng: number }) => void;
    let resolveSearchB!: (v: { name: string; lat: number; lng: number }) => void;
    mocks.searchPlace
      .mockImplementationOnce(() => new Promise((res) => void (resolveLbsA = res)))
      .mockImplementationOnce(() => new Promise((res) => void (resolveSearchB = res)));
    const searchHook = renderHook(() => usePlaceSearch((p) => onSelectPlace(p.name, p.lat, p.lng)));
    fireEvent.click(screen.getByRole('button', { name: '慢速远程地标' }));
    act(() => searchHook.result.current.setQuery('广州塔'));
    let searchTask!: Promise<void>;
    act(() => void (searchTask = searchHook.result.current.submit()));
    await act(async () => void resolveLbsA({ name: '慢速远程地标', lat: 21, lng: 111 }));
    expect(onSelectPlace).toHaveBeenCalledTimes(1);
    await act(async () => {
      resolveSearchB({ name: '广州塔', lat: 23.106, lng: 113.324 });
      await searchTask;
    });
    expect(onSelectPlace).toHaveBeenCalledTimes(2);
    expect(onSelectPlace).toHaveBeenLastCalledWith('广州塔', 23.106, 113.324);
    bumpLocationSelectionEpoch();
    expect(
      (screen.getByRole('button', { name: '慢速远程地标' }) as HTMLButtonElement).disabled,
    ).toBe(false);
    searchHook.unmount();
    bar.unmount();
  });
});
