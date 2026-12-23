/** @file 验证北京周期边界、任务记录校验及每日与每周独立重置。 */
import { describe, expect, it } from 'vitest';
import {
  currentTaskProgress,
  parseTaskProgress,
  toggleTaskProgress,
} from '../src/features/workbench/model/task-progress';
import { beijingDay, weekStart } from '../src/features/workbench/model/workbench-clock';

describe('手动清单周期', () => {
  it('北京午夜和跨年不受宿主时区影响，周日属于上一周', () => {
    expect(beijingDay(Date.parse('2026-12-31T15:59:59Z'))).toBe('2026-12-31');
    expect(beijingDay(Date.parse('2026-12-31T16:00:00Z'))).toBe('2027-01-01');
    expect(weekStart('2027-01-03')).toBe('2026-12-28');
    expect(weekStart('2027-01-04')).toBe('2027-01-04');
  });

  it('跨日只清空日常，跨周再清空周常，原记录不被修改', () => {
    /** initial、daily、both 是不可变更新链，保留原周期用于检查重置。 */
    const initial = currentTaskProgress(null, '2026-11-10');
    const daily = toggleTaskProgress(initial, '2026-11-10', 'foster');
    const both = toggleTaskProgress(daily, '2026-11-10', 'medal-shop');
    expect(currentTaskProgress(both, '2026-11-11').daily.checked).toEqual([]);
    expect(currentTaskProgress(both, '2026-11-11').weekly.checked).toEqual(['medal-shop']);
    expect(currentTaskProgress(both, '2026-11-16').weekly.checked).toEqual([]);
    expect(both.daily.checked).toEqual(['foster']);
    expect(initial.daily.checked).toEqual([]);
    expect(toggleTaskProgress(both, '2026-11-10', 'foster').daily.checked).toEqual([]);
  });

  it('只接受维护中的任务编号，不把任意编号保存成完成状态', () => {
    expect(() =>
      toggleTaskProgress(currentTaskProgress(null, '2026-11-10'), '2026-11-10', 'unknown'),
    ).toThrow('任务编号无效');
  });

  it('恢复时去重并丢弃旧版本已移除或周期不匹配的任务', () => {
    /** progress 是受控的旧版本记录，失效编号不破坏其他有效任务。 */
    const progress = currentTaskProgress(null, '2026-11-10');
    expect(
      parseTaskProgress({
        ...progress,
        daily: { date: '2026-11-10', checked: ['foster', 'foster', 'removed', 'medal-shop'] },
      }).daily.checked,
    ).toEqual(['foster']);
  });

  it.each([
    null,
    { version: 2 },
    {
      version: 1,
      daily: { date: '2026-02-30', checked: [] },
      weekly: { date: '2026-11-09', checked: [] },
    },
    {
      version: 1,
      daily: { date: '2026-11-10', checked: [true] },
      weekly: { date: '2026-11-09', checked: [] },
    },
    {
      version: 1,
      daily: { date: '2026-11-10', checked: [] },
      weekly: { date: '2026-11-10', checked: [] },
    },
  ])('损坏或未来版本记录必须报错，不能静默重置为默认值：%j', (value) => {
    expect(() => parseTaskProgress(value)).toThrow();
  });
});
