/** @file 整齐网格三模式（均分列槽 / 紧凑集中 / 自适应网格）与九向对齐预览计算，与 Rust 核心库 100% 同构。 */
import { computeAutofitPreview } from './grid-autofit-preview';
import {
  alignInSpan,
  gridColumnGuides,
  isLegacyFlushGrid,
  resolveGridOptions,
  slotSpan,
  type DisplayProfile,
  type ResolvedGridOptions,
} from './grid-options';
import type { LayoutSettings } from './layout-types';
import { sharedBorder, sharedVerticalBorder } from './snap-window';
import type { PreviewWindow } from './window-preview';

export {
  gridColumnGuides,
  isLegacyFlushGrid,
  resolveGridOptions,
  type DisplayProfile,
  type ResolvedGridOptions,
};

/** 计算整齐网格三模式下的预览窗口列表，坐标与 Rust 核心库 100% 一致。
 * @param selected 参与排列的窗口列表。
 * @param layout 当前排列设置。
 * @param work 目标显示器工作区尺寸。
 * @returns 预览窗口坐标与外框尺寸数组。
 */
export function computeGridPreview(
  selected: readonly DisplayProfile[],
  layout: LayoutSettings,
  work?: { width: number; height: number },
): PreviewWindow[] {
  if (selected.length === 0) return [];
  const opts = resolveGridOptions(layout);
  if (opts.gridStyle === 'autofit' && work) {
    return computeAutofitPreview(selected, layout, opts, work);
  }
  const columns = layout.columns;
  const rows = Math.max(1, Math.ceil(selected.length / columns));
  const usableW = work ? Math.max(1, work.width - 2 * layout.margin) : 0;
  const usableH = work ? Math.max(1, work.height - 2 * layout.margin) : 0;

  const result: PreviewWindow[] = new Array(selected.length);
  let y = layout.margin;
  let prevRowBottom = y;
  let prevRowBorder = 0;

  for (let rowIdx = 0; rowIdx < rows; rowIdx += 1) {
    const start = rowIdx * columns;
    const end = Math.min(selected.length, start + columns);
    if (rowIdx > 0) {
      const nextTop = Math.min(...selected.slice(start, end).map((item) => item.borderTop ?? 0));
      y = prevRowBottom - sharedVerticalBorder(prevRowBorder, nextTop, layout.gap) + layout.gap;
    }
    let rowBottom = y;
    let rowBorder = 0;

    if (opts.gridStyle === 'columns' && work) {
      for (let i = start; i < end; i += 1) {
        const item = selected[i];
        const bl = item.borderLeft ?? 0;
        const br = item.borderRight ?? 0;
        const [sl, sr] = slotSpan(layout.margin, usableW, columns, layout.gap, i - start);
        const visW = item.width - bl - br;
        const maxVisX = Math.max(layout.margin, work.width - layout.margin - visW);
        const rawVisX = alignInSpan(sl, sr, visW, opts.alignX);
        const visX = Math.max(layout.margin, Math.min(maxVisX, rawVisX));
        result[i] = {
          id: item.id,
          title: item.display,
          width: item.width,
          height: item.height,
          clientWidth: item.clientWidth ?? item.width,
          clientHeight: item.clientHeight ?? item.height,
          borderLeft: bl,
          borderRight: br,
          borderTop: item.borderTop ?? 0,
          borderBottom: item.borderBottom ?? 0,
          x: visX - bl,
          y,
          oversizedColumn: visW > sr - sl,
        };
      }
    } else {
      let cursorX = layout.margin;
      let prevRight = 0;
      for (let i = start; i < end; i += 1) {
        const item = selected[i];
        const bl = item.borderLeft ?? 0;
        const br = item.borderRight ?? 0;
        if (i === start && layout.margin === 0) cursorX -= bl;
        else if (i > start) cursorX -= sharedBorder(prevRight, bl, layout.gap);
        result[i] = {
          id: item.id,
          title: item.display,
          width: item.width,
          height: item.height,
          clientWidth: item.clientWidth ?? item.width,
          clientHeight: item.clientHeight ?? item.height,
          borderLeft: bl,
          borderRight: br,
          borderTop: item.borderTop ?? 0,
          borderBottom: item.borderBottom ?? 0,
          x: cursorX,
          y,
        };
        cursorX += item.width + layout.gap;
        prevRight = br;
      }
      if (work && opts.alignX !== 'start') {
        const first = result[start];
        const last = result[end - 1];
        const rowLeft = first.x + (layout.margin === 0 ? first.borderLeft : 0);
        const rowRight = last.x + last.width - (layout.margin === 0 ? last.borderRight : 0);
        const rowSpan = rowRight - rowLeft;
        const shiftX =
          opts.alignX === 'center'
            ? Math.max(0, Math.trunc((usableW - rowSpan) / 2))
            : Math.max(0, usableW - rowSpan);
        for (let i = start; i < end; i += 1) result[i].x += shiftX;
      }
    }

    for (let i = start; i < end; i += 1) {
      const bottom = y + selected[i].height;
      const bb = selected[i].borderBottom ?? 0;
      if (bottom > rowBottom) {
        rowBottom = bottom;
        rowBorder = bb;
      } else if (bottom === rowBottom) {
        rowBorder = Math.min(rowBorder, bb);
      }
    }
    prevRowBottom = rowBottom;
    prevRowBorder = rowBorder;
  }

  if (work && opts.alignY !== 'start') {
    const totalH = prevRowBottom - layout.margin - (layout.margin === 0 ? prevRowBorder : 0);
    const shiftY =
      opts.alignY === 'center'
        ? Math.max(0, Math.trunc((usableH - totalH) / 2))
        : Math.max(0, usableH - totalH);
    if (shiftY > 0) {
      for (const item of result) item.y += shiftY;
    }
  }
  return result;
}
