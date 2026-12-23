/** @file 验证官网公告 LBS 活动解析、缓存校验与动态 LBS 状态排序。 */
import { describe, expect, it } from 'vitest';
import { buildDynamicLbsItems } from '../src/features/virtual-location/lbs-events';
import {
  isOfficialNotice,
  officialNoticeUrl,
} from '../src/features/workbench/model/official-notice';
import {
  extractLbsEvent,
  extractLbsEvents,
} from '../src/features/workbench/model/official-notice-lbs';

describe('official-notice 与 official-notice-lbs 解析与校验边界', () => {
  it('覆盖跨年日期推算、同月简写、换行地点标签、泛称过滤与去重上限', () => {
    const crossYear = extractLbsEvent(
      [
        '1. 现世鬼王活动开启！',
        '※活动时间：1月2日-5日',
        '※活动地点：',
        '上海国家会展中心（西厅）、全国各地门店、杭州国际博览中心等地',
      ],
      '2026-12-30',
    );
    expect(crossYear?.start).toBe('2027-01-02');
    expect(crossYear?.end).toBe('2027-01-05');
    expect(crossYear?.locations).toEqual(['上海国家会展中心', '杭州国际博览中心']);

    const prevYear = extractLbsEvent(
      ['2. 线下主题快闪活动', '※时间：12月28日-12月30日', '※打卡地点：北京朝阳大悦城'],
      '2026-01-03',
    );
    expect(prevYear?.start).toBe('2025-12-28');
    expect(prevYear?.end).toBe('2025-12-30');

    const fallbackDate = extractLbsEvent(
      ['3. LBS 现世妖约', '※活动地址：广州琶洲保利世贸博览馆'],
      '2026-11-26',
    );
    expect(fallbackDate?.start).toBe('2026-11-26');
    expect(fallbackDate?.end).toBeUndefined();

    expect(extractLbsEvent(['无编号段落', '※地点：上海'], '2026-11-26')).toBeNull();
    expect(extractLbsEvent(['4. 普通副本更新', '※内容：新副本'], '2026-11-26')).toBeNull();

    const deduped = extractLbsEvents(
      [
        ['1. LBS鬼王', '※地点：上海国家会展中心'],
        ['1. LBS鬼王', '※地点：上海国家会展中心'],
      ],
      '2026-11-26',
    );
    expect(deduped).toHaveLength(1);
  });

  it('覆盖 officialNoticeUrl 异常链接、isOfficialNotice 的 lbsEvents 校验与动态排序', () => {
    expect(officialNoticeUrl('https://evil.example/news/update/20261126/23024_1.html')).toBeNull();
    expect(
      officialNoticeUrl('https://yys.163.com/news/update/20261126/23024_1.html?a=1'),
    ).toBeNull();
    expect(officialNoticeUrl('http://[::1')).toBeNull();

    const base = {
      title: '11月26日维护更新公告',
      url: 'https://yys.163.com/news/update/20261126/23024_123456.html',
      published: '2026-11-26',
      maintenance: '2026-11-26',
      activities: [{ names: ['活动甲'], start: '2026-11-26', rewards: ['奖励一'] }],
    };
    expect(isOfficialNotice(base)).toBe(true);
    expect(
      isOfficialNotice({
        ...base,
        lbsEvents: [{ title: 'LBS', start: '2026-11-26', end: '2026-11-20', locations: ['上海'] }],
      }),
    ).toBe(false);
    expect(
      isOfficialNotice({
        ...base,
        lbsEvents: [{ title: 'LBS', start: '2026-11-26', locations: [] }],
      }),
    ).toBe(false);
    expect(
      isOfficialNotice({
        ...base,
        lbsEvents: [
          {
            title: 'LBS',
            start: '2026-11-26',
            end: '2026-11-28',
            locations: ['上海国家会展中心'],
            detail: '展馆',
          },
        ],
      }),
    ).toBe(true);

    const items = buildDynamicLbsItems(
      [
        {
          ...base,
          lbsEvents: [
            { title: '已结束', start: '2026-11-01', end: '2026-11-02', locations: ['上海'] },
            { title: '即将开启', start: '2026-12-01', locations: ['北京'] },
            { title: '进行中', start: '2026-11-25', end: '2026-11-28', locations: ['广州'] },
          ],
        },
      ],
      '2026-11-26',
    );
    expect(items.map((item) => item.status)).toEqual(['active', 'upcoming', 'ended']);
  });
});
