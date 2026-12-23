/** @file 验证北京时间周三调度、失败保留缓存和手动检查去重。 */
import { afterEach, expect, it, vi } from 'vitest';
import type { OfficialNotice } from '../../src/features/workbench/model/official-notice';
import { createOfficialNoticeStore } from '../../src/features/workbench/services/official-notice-store';

/** 测试只使用自有缓存键；两个记录分别对应前一周和本周。 */
const cacheKey = 'test-workbench-official-notices';
const lastWeek: OfficialNotice = {
  title: '《阴阳师》手游11月18日维护更新公告',
  published: '2026-11-17',
  maintenance: '2026-11-18',
  url: 'https://yys.163.com/news/update/20261117/23024_1319827.html',
  activities: [],
};
const thisWeek: OfficialNotice = {
  title: '《阴阳师》手游11月25日维护更新公告',
  published: '2026-11-24',
  maintenance: '2026-11-25',
  url: 'https://yys.163.com/news/update/20261124/23024_1320575.html',
  activities: [],
};

afterEach(() => {
  vi.useRealTimers();
  localStorage.removeItem(cacheKey);
});

it('上周成功后在周三 7 点检查，重开应用不会重复请求', async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-11-18T07:00:00+08:00'));
  /** load 按官网两期公告顺序返回，store 是本次应用会话。 */
  const load = vi
    .fn<() => Promise<OfficialNotice>>()
    .mockResolvedValueOnce(lastWeek)
    .mockResolvedValue(thisWeek);
  const store = createOfficialNoticeStore(load, cacheKey);
  await store.refresh();
  vi.setSystemTime(new Date('2026-11-25T06:59:59+08:00'));
  await store.refresh();
  expect(load).toHaveBeenCalledTimes(1);
  vi.setSystemTime(new Date('2026-11-25T07:00:00+08:00'));
  await store.refresh();
  expect(load).toHaveBeenCalledTimes(2);
  /** restored 模拟应用重启并在周四进入工作台。 */
  const restored = createOfficialNoticeStore(load, cacheKey);
  vi.setSystemTime(new Date('2026-11-26T11:00:00+08:00'));
  await restored.refresh();
  expect(load).toHaveBeenCalledTimes(2);
  expect(restored.getSnapshot().notices).toEqual([thisWeek, lastWeek]);
});

it('错过周三会补查，延迟或失败时保留公告并等待下一次检查', async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-11-26T12:00:00+08:00'));
  /** load 模拟官网仍提供旧公告、失败和恢复；store 保留最近有效内容。 */
  const load = vi
    .fn<() => Promise<OfficialNotice>>()
    .mockResolvedValueOnce(lastWeek)
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValue(thisWeek);
  localStorage.setItem(
    cacheKey,
    JSON.stringify({
      notices: [lastWeek],
      checkedAt: Date.parse('2026-11-18T07:00:00+08:00'),
    }),
  );
  const store = createOfficialNoticeStore(load, cacheKey);
  expect(store.getSnapshot().notices).toEqual([lastWeek]);
  await store.refresh();
  expect(store.getSnapshot().phase).toBe('waiting');
  await store.refresh();
  expect(load).toHaveBeenCalledTimes(1);
  vi.setSystemTime(new Date('2026-11-26T16:00:00+08:00'));
  await store.refresh();
  expect(store.getSnapshot().phase).toBe('failed');
  expect(store.getSnapshot().notices).toEqual([lastWeek]);
  await Promise.all([store.refresh(true), store.refresh(true)]);
  expect(load).toHaveBeenCalledTimes(3);
  expect(store.getSnapshot().phase).toBe('idle');
  expect(store.getSnapshot().notices).toEqual([thisWeek, lastWeek]);
});
