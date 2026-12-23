// @vitest-environment jsdom
/** @file 验证动态 LBS 活动状态分类、置顶与时间倒排、去重、内置展馆秒命中与地理编码缓存。 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildDynamicLbsItems,
  LBS_COORDS_CACHE_KEY,
  resolveLbsSpot,
} from '../src/features/virtual-location/lbs-events';
import { lookupLbsLandmark } from '../src/features/virtual-location/lbs-landmarks';
import type { OfficialNotice } from '../src/features/workbench/official-notices';

function noticeOf(
  published: string,
  maintenance: string,
  lbsEvents: OfficialNotice['lbsEvents'],
): OfficialNotice {
  const compact = published.replace(/-/g, '');
  return {
    title: `《阴阳师》手游${maintenance}维护更新公告`,
    url: `https://yys.163.com/news/update/${compact}/23024_1320575.html`,
    published,
    maintenance,
    activities: [],
    lbsEvents,
  };
}

describe('动态 LBS 活动排序、内置地标库与地理编码缓存', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('按 active > upcoming > ended 置顶，同状态严格时间倒排并去重，同时预填内置展馆坐标', () => {
    const notices: OfficialNotice[] = [
      noticeOf('2026-11-17', '2026-11-18', [
        {
          title: '旧期漫展',
          start: '2026-11-20',
          end: '2026-11-22',
          locations: ['广州保利世贸博览馆'],
        },
        { title: '跨周重复鬼王', start: '2026-11-26', end: '2026-11-30', locations: ['旧地点'] },
      ]),
      noticeOf('2026-11-24', '2026-11-25', [
        {
          title: '更早往期快闪',
          start: '2026-11-10',
          end: '2026-11-12',
          locations: ['杭州天目里'],
        },
        {
          title: '跨周重复鬼王',
          start: '2026-11-26',
          end: '2026-11-30',
          locations: ['上海新国际博览中心'],
        },
        { title: '今日单日鬼王', start: '2026-11-28', locations: ['西博城'] },
        {
          title: '12月即将开启',
          start: '2026-12-05',
          end: '2026-12-07',
          locations: ['未知新展馆A'],
        },
        { title: '12月更晚活动', start: '2026-12-12', locations: [], detail: '全国指定门店' },
      ]),
    ];

    const items = buildDynamicLbsItems(notices, '2026-11-28');
    expect(items.map((item) => [item.title, item.status])).toEqual([
      ['今日单日鬼王', 'active'],
      ['跨周重复鬼王', 'active'],
      ['12月更晚活动', 'upcoming'],
      ['12月即将开启', 'upcoming'],
      ['旧期漫展', 'ended'],
      ['更早往期快闪', 'ended'],
    ]);
    /** 去重后保留新公告的地点与预填坐标。 */
    expect(items[1]?.spots[0]?.name).toBe('上海新国际博览中心');
    expect(items[1]?.spots[0]?.coords).toEqual({ lat: 31.2099, lng: 121.5646 });
    expect(items[0]?.spots[0]?.coords).toEqual({ lat: 30.4152, lng: 104.0753 });
    expect(items[3]?.spots[0]?.coords).toBeNull();
    expect(items[2]?.spots).toEqual([]);
    expect(items[2]?.detail).toBe('全国指定门店');
  });

  it('内置高频展馆支持精确/别名/展馆后缀秒命中，不触发网络请求', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    expect(lookupLbsLandmark('SNIEC')).toEqual({ lat: 31.2099, lng: 121.5646 });
    expect(lookupLbsLandmark('广州保利世贸博览馆4号馆')).toEqual({ lat: 23.0998, lng: 113.3627 });
    expect(lookupLbsLandmark('完全不存在的偏僻小镇')).toBeNull();

    const resolved = await resolveLbsSpot('杭州国际博览中心');
    expect(resolved).toEqual({ name: '杭州国际博览中心', lat: 30.2323, lng: 120.2336 });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('未收录地标走 Nominatim 地理编码并写入 localStorage 缓存，失败时返回 null 不编造坐标', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify([{ lat: '30.1234', lon: '120.5678', display_name: '某新展馆, 杭州' }]),
          { status: 200 },
        ),
      )
      .mockRejectedValueOnce(new Error('offline'));

    const first = await resolveLbsSpot('某新展馆');
    expect(first).toEqual({ name: '某新展馆', lat: 30.1234, lng: 120.5678 });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(JSON.parse(localStorage.getItem(LBS_COORDS_CACHE_KEY) ?? '{}')).toEqual({
      某新展馆: { lat: 30.1234, lng: 120.5678 },
    });

    /** 第二次直接命中本地缓存，不再请求网络。 */
    const second = await resolveLbsSpot('某新展馆');
    expect(second).toEqual({ name: '某新展馆', lat: 30.1234, lng: 120.5678 });
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    /** 网络异常返回 null，不编造假坐标。 */
    expect(await resolveLbsSpot('解析失败的新地点')).toBeNull();
    expect(await resolveLbsSpot('   ')).toBeNull();
  });
});
