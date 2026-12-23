/** @file 多屏排布画布 MonitorLayoutCanvas 的零间隙贴边判定与单像素接缝折叠算法。 */
import type { ResolvedTileBox } from "./monitor-layout-types.ts";

/** 相邻瓦片贴边判定百分比容差（吸收三等分小数舍入误差）。 */
const SEAM_EPSILON = 0.15;

/** 仅含可见百分比坐标的中间瓦片结构。 */
export interface VisibleTilePercentRect {
  /** 窗口唯一标识。 */
  readonly id: string;
  /** 窗口展示标题。 */
  readonly label: string;
  /** 相对工作区的可见左缘百分比。 */
  readonly leftPct: number;
  /** 相对工作区的可见顶缘百分比。 */
  readonly topPct: number;
  /** 相对工作区的可见宽度百分比。 */
  readonly widthPct: number;
  /** 相对工作区的可见高度百分比。 */
  readonly heightPct: number;
}

/** 计算给定区间集合是否连续完整覆盖目标线段 [start, end]。 */
function isSpanCovered(
  start: number,
  end: number,
  intervals: readonly (readonly [number, number])[],
): boolean {
  if (end - start <= SEAM_EPSILON || intervals.length === 0) return false;
  const sorted = [...intervals].sort((a, b) => a[0] - b[0]);
  let covered = start;
  for (const [segStart, segEnd] of sorted) {
    if (segStart > covered + SEAM_EPSILON) return false;
    if (segEnd > covered) covered = segEnd;
    if (covered >= end - SEAM_EPSILON) return true;
  }
  return false;
}

/** 计算各可见瓦片的贴边状态及右/底单像素接缝折叠标记，消除双线叠压与十字错茬。 */
export function resolveTileSeams(
  rects: readonly VisibleTilePercentRect[],
  gap?: number,
): ResolvedTileBox[] {
  return rects.map((box, index) => {
    const aRight = box.leftPct + box.widthPct;
    const aBottom = box.topPct + box.heightPct;
    const rightSpans: [number, number][] = [];
    const bottomSpans: [number, number][] = [];
    let touchAny = false;
    for (let otherIndex = 0; otherIndex < rects.length; otherIndex += 1) {
      if (otherIndex === index) continue;
      const other = rects[otherIndex];
      const bRight = other.leftPct + other.widthPct;
      const bBottom = other.topPct + other.heightPct;
      const vStart = Math.max(box.topPct, other.topPct);
      const vEnd = Math.min(aBottom, bBottom);
      if (vEnd - vStart > SEAM_EPSILON) {
        if (Math.abs(aRight - other.leftPct) <= SEAM_EPSILON) {
          rightSpans.push([vStart, vEnd]);
          touchAny = true;
        }
        if (Math.abs(box.leftPct - bRight) <= SEAM_EPSILON) touchAny = true;
      }
      const hStart = Math.max(box.leftPct, other.leftPct);
      const hEnd = Math.min(aRight, bRight);
      if (hEnd - hStart > SEAM_EPSILON) {
        if (Math.abs(aBottom - other.topPct) <= SEAM_EPSILON) {
          bottomSpans.push([hStart, hEnd]);
          touchAny = true;
        }
        if (Math.abs(box.topPct - bBottom) <= SEAM_EPSILON) touchAny = true;
      }
    }
    return {
      ...box,
      isFlush: gap === 0 || touchAny,
      collapseRight: isSpanCovered(box.topPct, aBottom, rightSpans),
      collapseBottom: isSpanCovered(box.leftPct, aRight, bottomSpans),
    };
  });
}
