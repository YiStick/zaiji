/** @file 验证七日普通首领和有依据的极模式日期，避免外推历史限时日程。 */
import { expect, it } from 'vitest';
import { fengmoTaskDetail } from '../src/features/workbench/model/fengmo-schedule';
import { beijingDay } from '../src/features/workbench/model/workbench-clock';

it.each([
  ['2026-11-09', '鬼灵歌伎', ''],
  ['2026-11-10', '蜃气楼', '极·蜃气楼'],
  ['2026-11-11', '土蜘蛛', '极·土蜘蛛'],
  ['2026-11-12', '荒骷髅', '极·荒骷髅'],
  ['2026-11-13', '地震鲶', '极·地震鲶'],
  ['2026-11-14', '胧车', ''],
  ['2026-11-15', '夜荒魂', ''],
])('%s 只展示有明确星期依据的首领', (day, normal, extreme) => {
  expect(fengmoTaskDetail(day)).toBe(`17:00 后 · ${normal}${extreme ? ` / ${extreme}` : ''}`);
});

it('北京周日跨周一时切换首领，非法日期不填充推测日程', () => {
  expect(fengmoTaskDetail(beijingDay(Date.parse('2026-11-15T15:59:59Z')))).toContain('夜荒魂');
  expect(fengmoTaskDetail(beijingDay(Date.parse('2026-11-15T16:00:00Z')))).toContain('鬼灵歌伎');
  expect(fengmoTaskDetail('2026-02-30')).toContain('待确认');
});
