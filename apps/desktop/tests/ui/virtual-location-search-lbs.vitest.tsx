/** @file 验证虚拟定位地点搜索 Hook 与动态 LBS 活动条交互分支。 */
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const searchMocks = vi.hoisted(() => ({
  searchPlace: vi.fn(),
}));

const lbsMocks = vi.hoisted(() => ({
  resolveLbsSpot: vi.fn(),
  refresh: vi.fn(async () => undefined),
  snapshot: {
    notices: [] as Array<{
      id: string;
      title: string;
      publishedAt: string;
      url: string;
      activities: [];
      lbsEvents: Array<{
        title: string;
        start: string;
        end: string;
        locations: string[];
        summary: string;
      }>;
    }>,
    checkedAt: Date.parse('2026-11-26T04:00:00Z') as number | null,
    phase: 'waiting' as 'idle' | 'checking' | 'waiting' | 'failed',
  },
}));

vi.mock('../../src/features/virtual-location/location-search', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../../src/features/virtual-location/location-search')>();
  return { ...actual, searchPlace: searchMocks.searchPlace };
});

vi.mock('../../src/features/virtual-location/lbs-events', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../../src/features/virtual-location/lbs-events')>();
  return { ...actual, resolveLbsSpot: lbsMocks.resolveLbsSpot };
});

vi.mock('../../src/features/workbench/official-notices', () => ({
  canFetchOfficialNotices: () => true,
  officialNoticeStore: {
    subscribe: () => () => undefined,
    getSnapshot: () => lbsMocks.snapshot,
    refresh: lbsMocks.refresh,
  },
}));

import { LbsEventsBar } from '../../src/features/virtual-location/LbsEventsBar';
import { usePlaceSearch } from '../../src/features/virtual-location/usePlaceSearch';

afterEach(() => {
  searchMocks.searchPlace.mockReset();
  lbsMocks.resolveLbsSpot.mockReset();
  lbsMocks.refresh.mockClear();
});

describe('usePlaceSearch 与 LbsEventsBar', () => {
  it('usePlaceSearch 支持空输入跳过、坐标直解析、名称命中/无结果与异常提示', async () => {
    const onFound = vi.fn();
    const { result } = renderHook(() => usePlaceSearch(onFound));

    await act(async () => {
      await result.current.submit();
    });
    expect(onFound).not.toHaveBeenCalled();

    act(() => result.current.setQuery('31.2304, 121.4737'));
    await act(async () => {
      await result.current.submit();
    });
    expect(onFound).toHaveBeenCalledWith(expect.objectContaining({ lat: 31.2304, lng: 121.4737 }));

    searchMocks.searchPlace.mockResolvedValueOnce({ name: '广州塔', lat: 23.1, lng: 113.32 });
    act(() => result.current.setQuery('广州塔'));
    await act(async () => {
      await result.current.submit();
    });
    expect(onFound).toHaveBeenLastCalledWith({ name: '广州塔', lat: 23.1, lng: 113.32 });

    searchMocks.searchPlace.mockResolvedValueOnce(null);
    act(() => result.current.setQuery('不存在地点'));
    await act(async () => {
      await result.current.submit();
    });
    expect(result.current.notice).toContain('没有找到该地点');

    searchMocks.searchPlace.mockRejectedValueOnce(new Error('地理服务超时'));
    act(() => result.current.setQuery('网络异常'));
    await act(async () => {
      await result.current.submit();
    });
    expect(result.current.notice).toBe('地理服务超时');
  });

  it('LbsEventsBar 展示等待状态、往期地点地理编码失败回退与主动同步', async () => {
    const onSelectPlace = vi.fn();
    const onFallbackQuery = vi.fn();
    lbsMocks.snapshot = {
      notices: [
        {
          id: 'n1',
          title: '历史公告',
          publishedAt: '2026-01-01',
          url: 'https://yys.163.com',
          activities: [],
          lbsEvents: [
            {
              title: '往期现世鬼王',
              start: '2026-01-01',
              end: '2026-01-02',
              locations: ['未收录地标甲', '未收录地标乙'],
              summary: '往期活动',
            },
          ],
        },
      ],
      checkedAt: Date.parse('2026-11-26T04:00:00Z'),
      phase: 'waiting',
    };
    render(<LbsEventsBar onSelectPlace={onSelectPlace} onFallbackQuery={onFallbackQuery} />);
    expect(screen.getByRole('status').textContent).toContain('本周周三公告尚未发布');

    fireEvent.click(screen.getByRole('button', { name: '同步周三公告' }));
    expect(lbsMocks.refresh).toHaveBeenCalledWith(true);

    lbsMocks.resolveLbsSpot.mockResolvedValueOnce(null);
    fireEvent.click(screen.getByRole('button', { name: /未收录地标甲/ }));
    await waitFor(() =>
      expect(onFallbackQuery).toHaveBeenCalledWith(
        '未收录地标甲',
        expect.stringContaining('未自动解析到'),
      ),
    );

    lbsMocks.resolveLbsSpot.mockRejectedValueOnce(new Error('fail'));
    fireEvent.click(screen.getByRole('button', { name: /未收录地标乙/ }));
    await waitFor(() =>
      expect(onFallbackQuery).toHaveBeenCalledWith(
        '未收录地标乙',
        expect.stringContaining('坐标失败'),
      ),
    );
  });
});
