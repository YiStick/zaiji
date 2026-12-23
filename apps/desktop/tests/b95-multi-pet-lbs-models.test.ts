/** @file 补齐 virtual-location 纯模型：lbs-landmarks、location-search 与 lbs-events 排序/缓存分支。 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildDynamicLbsItems,
  LBS_COORDS_CACHE_KEY,
  resolveLbsSpot,
} from '../src/features/virtual-location/lbs-events';
import { lookupLbsLandmark } from '../src/features/virtual-location/lbs-landmarks';
import { searchPlace } from '../src/features/virtual-location/location-search';
import type { OfficialNotice } from '../src/features/workbench/official-notices';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('b95 virtual-location 纯模型与缓存分支', () => {
  it('覆盖 lbs-landmarks 空输入、location-search HTTP错/越界/无名回退及 lbs-events 排序与缓存上限', async () => {
    expect(lookupLbsLandmark('   ---   ')).toBeNull();

    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce({ ok: false, status: 503 })
        .mockResolvedValueOnce({
          ok: true,
          json: async () => [{ lat: '999', lon: '10', display_name: '' }],
        })
        .mockResolvedValueOnce({
          ok: true,
          json: async () => [{ lat: '31.23', lon: '121.47', display_name: '' }],
        }),
    );
    await expect(searchPlace('上海')).rejects.toThrow('地点搜索失败');
    expect(await searchPlace('越界')).toBeNull();
    expect(await searchPlace('无名地')).toEqual({ name: '无名地', lat: 31.23, lng: 121.47 });

    // 模拟内存 localStorage 覆盖 64 条上限淘汰与无效条目跳过分支。
    const bag = new Map<string, string>();
    const bigCache: Record<string, unknown> = { bad: { lat: 'x', lng: 1 } };
    for (let i = 0; i < 65; i += 1) bigCache[`spot-${i}`] = { lat: 30 + i * 0.01, lng: 120 };
    bag.set(LBS_COORDS_CACHE_KEY, JSON.stringify(bigCache));
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => bag.get(k) ?? null,
      setItem: (k: string, v: string) => void bag.set(k, v),
    });
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => [{ lat: '30.5', lon: '120.5', display_name: '新点' }],
      }),
    );
    const resolved = await resolveLbsSpot('新展馆地点');
    expect(resolved?.lat).toBe(30.5);
    expect(Object.keys(JSON.parse(bag.get(LBS_COORDS_CACHE_KEY) ?? '{}')).length).toBe(64);

    const makeNotice = (
      maint: string,
      pub: string,
      title: string,
      withEvents = true,
    ): OfficialNotice => ({
      title,
      url: 'https://yys.163.com/n',
      maintenance: maint,
      published: pub,
      activities: [],
      ...(withEvents
        ? { lbsEvents: [{ title, start: '2026-05-01', end: '2026-05-05', locations: ['未知地'] }] }
        : {}),
    });
    const items = buildDynamicLbsItems(
      [
        makeNotice('2026-05-01', '2026-04-30', 'B活动'),
        makeNotice('2026-05-01', '2026-05-01', 'A活动'),
        makeNotice('2026-05-02', '2026-05-02', 'C活动'),
        makeNotice('2026-05-02', '2026-05-02', '无LBS', false),
      ],
      '2026-05-02',
    );
    expect(items.map((x) => x.title)).toEqual(['C活动', 'A活动', 'B活动']);
  });
});
