/** @file 同排透明边框完整重叠，按实际画面宽度贴边，保持尺寸及圆角。 */
import type { PositionedWindow } from './custom-window-positions';

/** 判断是否属于同一排接缝，排除只在上下细边框相交的窗口。
 * @param a 当前窗口。
 * @param b 待合并窗口。
 * @returns 是否可共同分配横向边框余量。
 */
function neighbors(a: PositionedWindow, b: PositionedWindow): boolean {
  /** 纵向有效重叠须大于细边框；横向距离只允许位于两侧边框以内。 */
  const overlapY = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  if (
    overlapY <=
    Math.max(a.borderTop ?? 0, a.borderBottom ?? 0, b.borderTop ?? 0, b.borderBottom ?? 0)
  )
    return false;
  if (
    Math.abs(a.y - b.y) > Math.max(a.borderTop ?? 0, b.borderTop ?? 0) &&
    Math.abs(a.y + a.height - b.y - b.height) > Math.max(a.borderBottom ?? 0, b.borderBottom ?? 0)
  )
    return false;
  const gap = a.x <= b.x ? b.x - a.x - a.width : a.x - b.x - b.width;
  const borders =
    a.x <= b.x
      ? (a.borderRight ?? 0) + (b.borderLeft ?? 0)
      : (b.borderRight ?? 0) + (a.borderLeft ?? 0);
  return Math.abs(gap) <= borders * 2;
}

/** 完整重叠同排双方边框，尺寸不足时保留空余工作区，不拉开接缝。
 * @param row 已按横坐标排序的窗口副本。
 * @param width 工作区物理宽度。
 * @returns 当前尺寸是否支持安全贴齐两边。
 */
function fitRow(row: PositionedWindow[], width: number): boolean {
  /** 叠放窗口可经邻窗形成分支；保留其坐标，不能把重叠项展开成额外列。 */
  if (
    row.some((window, index) => {
      /** next 是横向排序的下一窗，borders 限定细边框接缝的修正范围。 */
      const next = row[index + 1];
      if (!next) return false;
      const borders = (window.borderRight ?? 0) + (next.borderLeft ?? 0);
      return window.x + window.width - next.x > borders * 2;
    })
  )
    return true;
  /** 两端的内容边缘对准工作区，左侧细边框可位于负坐标。 */
  const first = row[0],
    last = row[row.length - 1];
  const left = 0 - (first.borderLeft ?? 0),
    right = width - last.width + (last.borderRight ?? 0);
  const touchesLeft = Math.abs(first.x) <= (first.borderLeft ?? 0);
  const touchesRight =
    Math.abs(last.x + last.width - (last.borderRight ?? 0) - width) <= (last.borderRight ?? 0);
  /** 双方边框完全重叠，宽度不足时不扩大接缝补齐屏幕。 */
  const overlaps = row
    .slice(0, -1)
    .map((window, index) => (window.borderRight ?? 0) + (row[index + 1].borderLeft ?? 0));
  const span =
    row.reduce((sum, window) => sum + window.width, 0) -
    overlaps.reduce((sum, value) => sum + value, 0);
  if (
    touchesLeft &&
    touchesRight &&
    span > width + (first.borderLeft ?? 0) + (last.borderRight ?? 0)
  ) {
    /** 存在超过双边细边框的人为轻微重叠时视为刻意叠放，保留原坐标而不误报超宽。 */
    const intentionalOverlap = row.some((window, index) => {
      const next = row[index + 1];
      if (!next) return false;
      const borders = (window.borderRight ?? 0) + (next.borderLeft ?? 0);
      return window.x + window.width - next.x > borders;
    });
    return intentionalOverlap;
  }
  let x = touchesLeft ? left : touchesRight ? right + last.width - span : first.x;
  for (const [index, window] of row.entries()) {
    window.x = x;
    const overlap = overlaps[index];
    if (overlap !== undefined) x += window.width - overlap;
  }
  return true;
}

/** 找出各排并修正预览，保留无法安全贴齐时的冲突提示。
 * @param windows 完整窗口矩形及四边框。
 * @param work 工作区大小，缺失时不猜测屏幕边缘。
 * @returns 修正后的副本，不修改窗口配置。
 */
export function fitHorizontalEdges<T extends PositionedWindow>(
  windows: T[],
  work?: { width: number },
): T[] {
  /** result 为独立矩形副本，pending 用于逐排遍历。 */
  const result = windows.map((window) => ({ ...window }));
  const pending = [...result];
  if (!work) return result;
  while (pending.length) {
    const first = pending.shift();
    if (!first) break;
    const row = [first];
    for (let cursor = 0; cursor < row.length; cursor += 1) {
      let candidate = 0;
      while (candidate < pending.length) {
        if (neighbors(row[cursor], pending[candidate])) row.push(...pending.splice(candidate, 1));
        else candidate += 1;
      }
    }
    row.sort((a, b) => a.x - b.x);
    if (!fitRow(row, work.width)) for (const window of row) window.conflict = true;
  }
  return result;
}
