/** @file 中间窗口同时参考左右邻窗吸附，防止一侧接缝变厚、另一侧变薄。 */
import type { SnapRect } from './snap-window';

/** 在左右吸附候选都接近时平衡接缝，只移动当前窗口，不调整邻窗。
 * @param rect 当前窗口及候选位置。
 * @param others 当前显示器上的其他窗口。
 * @param threshold 最大横向吸附距离。
 * @returns 安全的平衡横坐标；缺少双侧邻窗时为空。
 */
export function balancedSnapX(
  rect: SnapRect,
  others: SnapRect[],
  threshold: number,
): number | undefined {
  /** 只考虑纵向主要区域相交的邻窗，排除上下行交界处的窗口。 */
  const neighbors = others.filter(
    (other) =>
      Math.min(rect.y + rect.height, other.y + other.height) - Math.max(rect.y, other.y) >
      Math.min(rect.height, other.height) / 2,
  );
  const left = neighbors
    .filter((other) => other.x < rect.x)
    .map((other) => ({
      other,
      target: other.x + other.width - (other.borderRight ?? 0) - (rect.borderLeft ?? 0),
    }))
    .filter((item) => Math.abs(item.target - rect.x) <= threshold)
    .sort((a, b) => Math.abs(a.target - rect.x) - Math.abs(b.target - rect.x))[0];
  const right = neighbors
    .filter((other) => other.x > rect.x)
    .map((other) => ({
      other,
      target: other.x - rect.width + (rect.borderRight ?? 0) + (other.borderLeft ?? 0),
    }))
    .filter((item) => Math.abs(item.target - rect.x) <= threshold)
    .sort((a, b) => Math.abs(a.target - rect.x) - Math.abs(b.target - rect.x))[0];
  if (!left || !right) return undefined;
  /** 两个候选之间按整数取中点，接缝余量不再全部推给其中一侧，但绝不侵入任一侧画面。 */
  const target = Math.round((left.target + right.target) / 2);
  const leftCapacity = (left.other.borderRight ?? 0) + (rect.borderLeft ?? 0);
  const rightCapacity = (rect.borderRight ?? 0) + (right.other.borderLeft ?? 0);
  const leftOverlap = left.other.x + left.other.width - target;
  const rightOverlap = target + rect.width - right.other.x;
  if (leftOverlap > leftCapacity || rightOverlap > rightCapacity) return undefined;
  return Math.abs(target - rect.x) <= threshold ? target : undefined;
}
