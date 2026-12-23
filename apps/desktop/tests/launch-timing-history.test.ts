/** @file 验证性能计时历史的条数、字节预算及损坏存储恢复，不写入真实账号数据。 */
import { beforeEach, expect, it } from 'vitest';
import {
  saveLaunchTiming,
  type LaunchTiming,
} from '../src/features/multi-launch/services/launch-timing';

/** 最小有效计时，仅包含时间和完成数量。 */
const timing: LaunchTiming = {
  createMs: 1,
  waitMs: 2,
  resizeMs: 3,
  layoutMs: 4,
  totalMs: 10,
  requested: 4,
  started: 4,
  ready: 4,
  failures: 0,
  cancelled: false,
  visible: 4,
  layoutDone: true,
};
beforeEach(() => localStorage.clear());

it('最近一百次计时按顺序保留，旧记录逐步淘汰', () => {
  for (let index = 0; index < 120; index += 1) saveLaunchTiming({ ...timing, totalMs: index });
  const stored: unknown = JSON.parse(localStorage.getItem('pinganchong-launch-timing-v1') ?? '[]');
  expect(stored).toHaveLength(100);
  expect(stored).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ totalMs: 20 }),
      expect.objectContaining({ totalMs: 119 }),
    ]),
  );
  expect(stored).not.toEqual(expect.arrayContaining([expect.objectContaining({ totalMs: 19 })]));
});

it('过大的旧缓存按字节预算淘汰，损坏JSON也不影响本轮结果', () => {
  localStorage.setItem(
    'pinganchong-launch-timing-v1',
    JSON.stringify([{ ...timing, padding: 'x'.repeat(2 * 1024 * 1024) }]),
  );
  saveLaunchTiming(timing);
  expect(JSON.parse(localStorage.getItem('pinganchong-launch-timing-v1') ?? '[]')).toHaveLength(1);
  localStorage.setItem('pinganchong-launch-timing-v1', '{');
  saveLaunchTiming(timing);
  expect(JSON.parse(localStorage.getItem('pinganchong-launch-timing-v1') ?? '[]')).toHaveLength(1);
});
