/** @file 补齐 LbsEventsBar、LbsFeaturedCard、useVirtualLocation 与 VirtualLocationPage 分支。 */
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const lbsMocks = vi.hoisted(() => ({
  invoke: vi.fn<(cmd: string, args?: Record<string, unknown>) => Promise<unknown>>(),
  isTauri: { current: true },
  canFetch: { current: false },
  noticeState: {
    notices: [] as unknown[],
    phase: 'failed' as 'idle' | 'checking' | 'waiting' | 'failed',
    checkedAt: null as number | null,
  },
  resolveSpot: vi.fn(),
}));

vi.mock('@tauri-apps/api/core', () => ({
  invoke: lbsMocks.invoke,
  isTauri: () => lbsMocks.isTauri.current,
}));
vi.mock('../../src/features/workbench/official-notices', () => ({
  canFetchOfficialNotices: () => lbsMocks.canFetch.current,
  officialNoticeStore: {
    subscribe: () => () => {},
    getSnapshot: () => lbsMocks.noticeState,
    refreshNow: vi.fn(async () => {}),
  },
}));
vi.mock('../../src/features/virtual-location/lbs-events', async (orig) => {
  const real = await orig<typeof import('../../src/features/virtual-location/lbs-events')>();
  return {
    ...real,
    resolveLbsSpot: (...args: unknown[]) => lbsMocks.resolveSpot(...args),
  };
});

import { LbsEventsBar } from '../../src/features/virtual-location/LbsEventsBar';
import { LbsFeaturedCard } from '../../src/features/virtual-location/LbsFeaturedCard';
import { useVirtualLocation } from '../../src/features/virtual-location/useVirtualLocation';

beforeEach(() => {
  lbsMocks.invoke.mockReset();
  lbsMocks.canFetch.current = false;
  lbsMocks.noticeState = { notices: [], phase: 'failed', checkedAt: null };
  lbsMocks.resolveSpot.mockReset();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('b95 LbsEventsBar 与 LbsFeaturedCard 分支', () => {
  it('覆盖同步失败文案、同步中按钮、常用城市点击、重复往期地点去重、单日/无详情卡片', async () => {
    const onSelect = vi.fn();
    const onFallback = vi.fn();
    lbsMocks.noticeState = {
      phase: 'failed',
      checkedAt: null,
      notices: [
        {
          id: 'n1',
          title: '维护',
          url: 'https://yys.163.com/1',
          maintenance: '2020-01-01',
          published: '2020-01-01',
          events: [],
          lbsEvents: [
            {
              title: '旧活动1',
              start: '2020-01-01',
              end: '2020-01-01',
              locations: ['上海CP', '上海CP'],
            },
          ],
        },
      ],
    };
    const { rerender } = render(
      <LbsEventsBar onSelectPlace={onSelect} onFallbackQuery={onFallback} />,
    );
    expect(screen.getByText(/官网公告同步失败/)).toBeTruthy();
    expect(screen.getByRole('button', { name: '同步周三公告' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /广州/ }));
    expect(onSelect).toHaveBeenCalled();

    // checking 态与重入锁（resolvingKey !== null）。
    let finishResolve!: (v: unknown) => void;
    lbsMocks.resolveSpot.mockReturnValueOnce(new Promise((r) => (finishResolve = r)));
    lbsMocks.canFetch.current = true;
    lbsMocks.noticeState = { ...lbsMocks.noticeState, phase: 'checking' };
    rerender(<LbsEventsBar onSelectPlace={onSelect} onFallbackQuery={onFallback} />);
    expect(screen.getByRole('button', { name: '同步中…' })).toBeTruthy();
    const spotBtn = screen.getByRole('button', { name: /上海CP/ });
    fireEvent.click(spotBtn);
    fireEvent.click(spotBtn);
    await act(async () => {
      finishResolve({ name: '', lat: 31.2, lng: 121.5 });
      await Promise.resolve();
    });
    expect(onSelect).toHaveBeenCalledWith('上海CP', 31.2, 121.5);

    // LbsFeaturedCard 短日期、单日无 end、空 detail 默认提示。
    render(
      <LbsFeaturedCard
        item={{
          id: 'f1',
          title: '单日活动',
          start: '05-01',
          maintenance: '2026-05-01',
          status: 'upcoming',
          spots: [],
          noticeUrl: 'https://yys.163.com/2',
        }}
        resolvingKey={null}
        onPickSpot={vi.fn()}
      />,
    );
    expect(screen.getByText('05-01')).toBeTruthy();
    expect(screen.getByText(/多门店\/范围开放/)).toBeTruthy();
  });
});

describe('b95 useVirtualLocation 桌面桥接异常、读状态、覆盖告警与空坐标校验分支', () => {
  it('覆盖 refresh 失败、空选窗拦截、readStatus、override 与未通知服务端文案', async () => {
    vi.stubGlobal('__TAURI_INTERNALS__', {});
    lbsMocks.invoke.mockRejectedValueOnce(new Error('scan-down'));
    const h = renderHook(() => useVirtualLocation());
    await act(async () => Promise.resolve());
    expect(h.result.current.error).toContain('scan-down');

    // selected 为空时 apply/restore/readStatus 均安全跳过。
    await act(async () => {
      await h.result.current.readStatus();
    });

    // 刷新得到可读进程并执行 status / apply（未通知服务端 / 携带 error / 游戏覆盖告警）。
    lbsMocks.invoke.mockImplementation(async (cmd) => {
      if (cmd === 'list_game_clients') return [{ pid: 77, readable: true, error: null }];
      if (cmd === 'desktop_location') {
        return {
          status: 'ok',
          matches: false,
          synced: false,
          error: '轻微提示',
          applied: true,
          current: { latitude: 30, longitude: 120 },
          restorable: true,
        };
      }
      return undefined;
    });
    await act(async () => {
      await h.result.current.refresh();
    });
    act(() => {
      h.result.current.setSelected([77]);
      h.result.current.setLat('');
      h.result.current.setLng('');
    });
    await act(async () => {
      await h.result.current.apply();
    });
    expect(h.result.current.error).toContain('坐标无效');

    await act(async () => {
      await h.result.current.readStatus();
    });
    expect(h.result.current.results[77]?.text).toContain('重新获取定位');

    lbsMocks.invoke.mockImplementationOnce(async () => ({
      status: 'ok',
      matches: true,
      synced: false,
      applied: true,
      current: { latitude: 30, longitude: 120 },
      restorable: true,
    }));
    act(() => {
      h.result.current.setLat('30');
      h.result.current.setLng('120');
    });
    await act(async () => {
      await h.result.current.apply();
    });
    expect(h.result.current.results[77]?.text).toContain('未能通知游戏同步服务端');
    h.unmount();
  });
});
