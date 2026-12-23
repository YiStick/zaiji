/** @file 核对御魂日历的日期边界、周末规则及本地御魂素材。 */
import { existsSync } from 'node:fs';
import { expect, it } from 'vitest';
import { calendarWeek } from '../src/features/growth-calendar/model/calendar-week';
import { soulDropGroups, soulDungeons } from '../src/features/growth-calendar/model/soul-drops';
import { beijingDay } from '../src/shared/time/beijing-date';

it('北京周日午夜跨月时，日历切换至下一周周一', () => {
  /** before 和 after 分别对应北京周日 23:59 与周一零点。 */
  const before = calendarWeek(beijingDay(Date.parse('2026-11-01T15:59:00Z')));
  const after = calendarWeek(beijingDay(Date.parse('2026-11-01T16:00:00Z')));
  expect(before.map((day) => day.date)).toEqual([
    '2026-10-26',
    '2026-10-27',
    '2026-10-28',
    '2026-10-29',
    '2026-10-30',
    '2026-10-31',
    '2026-11-01',
  ]);
  expect(after[0]).toMatchObject({ date: '2026-11-02', weekday: 'mon' });
  expect(after[6]).toMatchObject({ date: '2026-11-08', weekday: 'sun' });
});

it('八岐大蛇保留不同层的掉落区别及周末专属和助势全池', () => {
  /** wednesday 和 saturday 分别核对平日叠加和周末专属，不把助势加到高阶副本。 */
  const wednesday = soulDropGroups('orochi', 'wed');
  const saturday = soulDropGroups('orochi', 'sat');
  expect(wednesday.map((group) => group.suitIds)).toEqual([
    ['300008', '300009', '300027', '300035'],
    ['300102'],
    ['300012'],
    ['300090', '300012'],
    ['300055', '300012'],
  ]);
  expect(saturday[1].suitIds).toHaveLength(8);
  expect(saturday[1].suitIds).toContain('300101');
  expect(saturday[2].note).toContain('常规全池');
  expect(saturday[3].suitIds).toContain('300085');
  expect(saturday[4].suitIds).toContain('300058');
  expect(soulDropGroups('orochi', 'sun')).toEqual(saturday);
});

it('永生之海仅周日开放六种专属，日轮与业原火专属每日固定', () => {
  expect(soulDropGroups('sea', 'sat')[0].suitIds).toEqual(['300081', '300084']);
  expect(soulDropGroups('sea', 'sun')[0].suitIds).toHaveLength(6);
  expect(soulDropGroups('solar', 'mon')).toEqual(soulDropGroups('solar', 'sun'));
  expect(soulDropGroups('yeyuanhu', 'mon')[0]).toEqual(soulDropGroups('yeyuanhu', 'sun')[0]);
});

it('所有日期的已登记掉落都有本地图标，每组提供内容或掉落规则', () => {
  /** days 覆盖完整一周，验证每个副本的两种显示模式使用的相同资料。 */
  const days = calendarWeek('2026-11-25');
  for (const dungeon of soulDungeons) {
    for (const day of days) {
      for (const group of soulDropGroups(dungeon.value, day.weekday)) {
        expect(group.suitIds.length > 0 || Boolean(group.note)).toBe(true);
        expect(new Set(group.suitIds).size).toBe(group.suitIds.length);
        for (const suitId of group.suitIds) {
          expect(existsSync('public/assets/souls/' + suitId + '.png')).toBe(true);
        }
      }
    }
  }
});
