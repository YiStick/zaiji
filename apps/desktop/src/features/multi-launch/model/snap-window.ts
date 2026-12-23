/** @file 计算预览拖动时窗口与工作区、其他窗口边缘的吸附，复用 @zaiji/game-assets 统一透明边框契约。 */
import { sharedHorizontalBorder, sharedVerticalBorder } from '@zaiji/game-assets';
import { balancedSnapX } from './window-snap-balance';

/** 工作区内的可见窗口矩形。 */
export interface SnapRect {
  /** 相对工作区的原点与可见尺寸。 */ x: number;
  y: number;
  width: number;
  height: number;
  /** 可共用的四条细边框，不包含标题栏。 */ borderLeft?: number;
  borderRight?: number;
  borderTop?: number;
  borderBottom?: number;
}

/** 左右零间距重叠双方完整透明细边框，让游戏画面内沿相接（复用底层统一契约）。 */
export const sharedBorder = sharedHorizontalBorder;

export { sharedVerticalBorder };

/** 根据距离阈值选择最靠近的边缘，避免远处窗口影响拖动。
 * @param value 当前坐标。
 * @param candidates 候选边缘坐标。
 * @param threshold 最大吸附距离。
 * @returns 吸附后或原始坐标。
 */
function nearest(value: number, candidates: number[], threshold: number): number {
  /** best 和 distance 记录当前最近且符合阈值的候选。 */
  let best = value;
  let distance = threshold + 1;
  for (const candidate of candidates) {
    /** delta 为当前指针位置距候选边缘的距离。 */
    const delta = Math.abs(candidate - value);
    if (delta <= threshold && delta < distance) {
      best = candidate;
      distance = delta;
    }
  }
  return best;
}

/** 判断两个区间是否相交或接近，以限制相邻窗口之间的吸附。
 * @param a 起点和终点。
 * @param b 另一窗口的起点和终点。
 * @param threshold 最大允许间隔。
 * @returns 两个区间是否足够接近。
 */
function nearRange(a: [number, number], b: [number, number], threshold: number): boolean {
  return a[0] <= b[1] + threshold && b[0] <= a[1] + threshold;
}

/** 将窗口吸附到工作区边缘和相邻窗口的可见边界。
 * @param rect 正在拖动的窗口与位置。
 * @param others 同一显示器上参与排列的其他窗口。
 * @param work 工作区宽高。
 * @param thresholdX 横向吸附阈值。
 * @param thresholdY 纵向吸附阈值。
 * @returns 限制在工作区内的窗口坐标。
 */
export function snapWindow(
  rect: SnapRect,
  others: SnapRect[],
  work: { width: number; height: number },
  thresholdX: number,
  thresholdY: number,
): { x: number; y: number } {
  /** 左右细边框可以同时位于屏幕外；纵向继续保留完整标题栏。 */
  const minX = 0 - (rect.borderLeft ?? 0);
  const maxX = Math.max(minX, work.width - rect.width + (rect.borderRight ?? 0));
  const maxY = Math.max(0, work.height - rect.height + (rect.borderBottom ?? 0));
  const xs = [minX, maxX];
  const ys = [0, maxY];
  for (const other of others) {
    if (nearRange([rect.y, rect.y + rect.height], [other.y, other.y + other.height], thresholdY)) {
      xs.push(
        other.x - rect.width + sharedBorder(rect.borderRight, other.borderLeft),
        other.x + other.width - sharedBorder(other.borderRight, rect.borderLeft),
        other.x,
        other.x + other.width - rect.width,
      );
    }
    if (nearRange([rect.x, rect.x + rect.width], [other.x, other.x + other.width], thresholdX)) {
      ys.push(
        other.y - rect.height + sharedVerticalBorder(rect.borderBottom, other.borderTop),
        other.y + other.height - sharedVerticalBorder(other.borderBottom, rect.borderTop),
        other.y,
        other.y + other.height - rect.height,
      );
    }
  }
  /** 屏幕贴边优先于相邻窗口对齐，避免其他窗口的 x=0 把左边框拉回屏幕内。 */
  const snappedY = Math.round(Math.max(0, Math.min(maxY, nearest(rect.y, ys, thresholdY))));
  const balancedX = balancedSnapX({ ...rect, y: snappedY }, others, thresholdX);
  const edgeX =
    Math.abs(rect.x - minX) <= thresholdX
      ? minX
      : Math.abs(rect.x - maxX) <= thresholdX
        ? maxX
        : (balancedX ?? nearest(rect.x, xs, thresholdX));
  return { x: Math.round(Math.max(minX, Math.min(maxX, edgeX))), y: snappedY };
}
