/** @file 验证新旧快照、余额隔离和寄养与活动分类错误，不把未知或损坏当作零。 */
import { expect, it } from 'vitest';
import type { AccountSnapshot } from '../src/shared/types/account-types';
import type { VersionActivity } from '../src/shared/types/workbench-types';
import {
  activitiesFromSnapshot,
  fosterIncomeFromSnapshot,
} from '../src/features/workbench/model/snapshot-data';
import { captureLabel } from '../src/features/workbench/model/workbench-clock';

/** 完整固定时间活动，仅使用人工构造的数据。 */
const activity: VersionActivity = {
  id: 'a1',
  title: '测试活动',
  category: '活动总览',
  start: '2026-11-10',
  end: '2026-11-17',
  startTime: '08:00',
  endTime: '23:59',
};

it('旧快照与未读取保持未知，账号余额不能被当成寄养累计', () => {
  expect(fosterIncomeFromSnapshot(null)).toEqual({ value: null, error: '' });
  expect(
    fosterIncomeFromSnapshot({
      items: [
        { id: 900002, amount: 9000 },
        { id: 900003, amount: 8000 },
      ],
    }).value,
  ).toBeNull();
  expect(activitiesFromSnapshot({}).value).toBeNull();
});

it('完整零值和空日历保持成功，读取错误优先于可能存在的部分数据', () => {
  expect(
    fosterIncomeFromSnapshot({ unclaimed_foster_reward: { jade: 0, energy: 0 } }).value,
  ).toEqual({ jade: 0, energy: 0 });
  expect(activitiesFromSnapshot({ activity_calendar: [] }).value).toEqual([]);
  expect(
    fosterIncomeFromSnapshot({
      unclaimed_foster_reward: { jade: 10, energy: 20 },
      errors: { unclaimed_foster_reward: 'partial' },
    }).error,
  ).toContain('读取失败');
  expect(
    activitiesFromSnapshot({
      activity_calendar: [activity],
      errors: { activity_calendar: 'partial' },
    }).value,
  ).toBeNull();
});

it.each([-1, 1.5, true, '10', undefined, Number.MAX_SAFE_INTEGER + 1])(
  '任一累计数量损坏都不能显示部分成功：%s',
  (amount) => {
    /** snapshot 模拟不可信历史文件，故意越过静态类型来验证运行时边界。 */
    const snapshot = {
      unclaimed_foster_reward: { jade: 10, energy: amount },
    } as unknown as AccountSnapshot;
    expect(fosterIncomeFromSnapshot(snapshot).value).toBeNull();
    expect(fosterIncomeFromSnapshot(snapshot).error).toContain('格式无效');
  },
);

it('日历拒绝重复编号、非法自然日、时刻和反向区间，不悄悄丢弃坏行', () => {
  expect(activitiesFromSnapshot({ activity_calendar: [activity] }).value).toEqual([activity]);
  for (const invalid of [
    { ...activity, start: '2026-02-30' },
    { ...activity, startTime: '24:00' },
    { ...activity, end: '2026-11-01' },
  ]) {
    expect(
      activitiesFromSnapshot({ activity_calendar: [activity, { ...invalid, id: 'broken' }] }).value,
    ).toBeNull();
  }
  expect(activitiesFromSnapshot({ activity_calendar: [activity, activity] }).error).toContain(
    '不完整',
  );
});

it('读取时间明确按北京时间呈现，缺失或非法时间保持未知', () => {
  expect(captureLabel('2026-11-10T00:30:00Z')).toContain('08:30');
  expect(captureLabel('bad')).toBe('读取时间未知');
});
