/** @file 验证版本活动在跨月、边界裁剪和截止状态下的时间轴语义，不连接真实游戏。 */
import { describe, expect, it } from 'vitest';
import { shiftDate } from '../src/features/workbench/model/calendar-model';
import {
  activitySpan,
  activityStatus,
  timelineDays,
  timelineMonths,
} from '../src/features/workbench/model/timeline-model';

describe('工作台版本活动时间轴', () => {
  it('跨月活动覆盖开始和结束当天，11 月 10 日落在第十四列', () => {
    expect(activitySpan({ start: '2026-10-28', end: '2026-11-10' }, '2026-10-28', 21)).toEqual({
      column: 1,
      days: 14,
      continuesBefore: false,
      continuesAfter: false,
    });
    expect(activitySpan({ start: '2026-11-10', end: '2026-11-10' }, '2026-10-28', 21)?.column).toBe(
      14,
    );
  });

  it('长活动裁剪到视区时保留左右延续信息', () => {
    expect(activitySpan({ start: '2026-09-09', end: '2026-11-30' }, '2026-10-28', 21)).toEqual({
      column: 1,
      days: 21,
      continuesBefore: true,
      continuesAfter: true,
    });
  });

  it('排除完全在视区前后或空视区的活动', () => {
    expect(activitySpan({ start: '2026-10-01', end: '2026-10-27' }, '2026-10-28', 21)).toBeNull();
    expect(activitySpan({ start: '2026-11-18', end: '2026-11-20' }, '2026-10-28', 21)).toBeNull();
    expect(activitySpan({ start: '2026-10-28', end: '2026-11-10' }, '2026-10-28', 0)).toBeNull();
  });

  it('月份标题与日期列保持同样的跨月跨度', () => {
    expect(timelineMonths(timelineDays('2026-10-28', 21))).toEqual([
      { title: '2026 年 10 月', column: 1, days: 4 },
      { title: '2026 年 11 月', column: 5, days: 17 },
    ]);
  });

  it('跨年和闰日按自然日推进，不受宿主时区影响', () => {
    expect(shiftDate('2026-12-31', 1)).toBe('2027-01-01');
    expect(timelineDays('2028-02-28', 3)).toEqual(['2028-02-28', '2028-02-29', '2028-03-01']);
  });

  it.each([
    ['2026-11-11', '2026-11-17', '未开始'],
    ['2026-10-28', '2026-11-09', '已结束'],
    ['2026-10-28', '2026-11-10', '今日结束'],
    ['2026-10-28', '2026-11-12', '即将结束'],
    ['2026-10-28', '2026-11-17', '进行中'],
  ])('起止 %s—%s 应显示 %s', (start, end, expected) => {
    expect(activityStatus({ start, end }, '2026-11-10')).toBe(expected);
  });
});
