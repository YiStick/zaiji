/** @file 验证整排排列后的中间窗口拖动不会退回单侧吸附，导致接缝不一致。 */
import { expect, it } from 'vitest';
import { snapWindow } from '../src/features/multi-launch/model/snap-window';

/** 当前150%缩放实测窗口尺寸和四边框，保留完整标题区域。 */
const frame = {
  width: 1284,
  height: 767,
  borderLeft: 2,
  borderRight: 2,
  borderTop: 2,
  borderBottom: 2,
};
const work = { width: 3840, height: 2088 };
const others = [
  { ...frame, x: -2, y: 0 },
  { ...frame, x: 2558, y: 0 },
  { ...frame, x: -2, y: 763 },
];

it.each([1277, 1278, 1280, 1288])('中间窗口拖到 x=%s 时同时平衡左右接缝', (x) => {
  const result = snapWindow({ ...frame, x, y: 100 }, others, work, 20, 20);
  expect(result).toEqual({ x: 1278, y: 100 });
  expect(result.x + frame.borderLeft - (others[0].x + frame.width - frame.borderRight)).toBe(0);
  expect(others[1].x + frame.borderLeft - (result.x + frame.width - frame.borderRight)).toBe(0);
});

it('缺少双侧邻窗时保留单侧吸附，不追随其他行的窗口', () => {
  const result = snapWindow({ ...frame, x: 1280, y: 100 }, [others[0], others[2]], work, 20, 20);
  expect(result.x).toBe(1278);
  expect(result.y).toBe(100);
});
