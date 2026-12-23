/** @file 自适应网格模式的纯预览计算：按三边隐藏与上下单层透明边框扣除后计算各格最大尺寸，与 Rust 核心 100% 同构。 */
import type { LayoutSettings } from './layout-types';
import {
  alignInSpan,
  slotSpan,
  type DisplayProfile,
  type ResolvedGridOptions,
} from './grid-options';
import { sharedVerticalBorder } from './snap-window';
import type { PreviewWindow } from './window-preview';

/** 计算自适应网格单元格水平可隐藏（显示器外沿）或共享（列间零间距）的透明细边框像素。
 * @param col 列索引。
 * @param columns 总列数。
 * @param bl 左透明边框。
 * @param br 右透明边框。
 * @param gap 窗口间距。
 * @param margin 工作区外留白。
 * @returns [左内缩, 右内缩] 物理像素元组。
 */
function autofitHorizontalInsets(
  col: number,
  columns: number,
  bl: number,
  br: number,
  gap: number,
  margin: number,
): readonly [number, number] {
  const left = col > 0 ? (gap === 0 ? Math.max(0, bl) : 0) : margin === 0 ? Math.max(0, bl) : 0;
  const right =
    col + 1 < columns ? (gap === 0 ? Math.max(0, br) : 0) : margin === 0 ? Math.max(0, br) : 0;
  return [left, right];
}

/** 计算自适应网格单元格垂直可共享（行间 1 层透明细边框）或隐藏（底边藏出工作区）的像素。
 * @param row 行索引。
 * @param rows 总行数。
 * @param bt 顶透明边框。
 * @param bb 底透明边框。
 * @param gap 窗口间距。
 * @param margin 工作区外留白。
 * @returns 垂直扣除像素数。
 */
function autofitVerticalInset(
  row: number,
  rows: number,
  bt: number,
  bb: number,
  gap: number,
  margin: number,
): number {
  if (row + 1 < rows) return sharedVerticalBorder(bb, bt, gap);
  return margin === 0 ? Math.max(0, bb) : 0;
}

/** 计算自适应网格模式下各窗口的临时缩放尺寸与居中/对齐坐标（与 Rust 核心库 100% 同构）。
 * @param selected 参与排列的窗口列表。
 * @param layout 当前排列设置。
 * @param opts 归一化网格选项。
 * @param work 目标显示器工作区尺寸。
 * @returns 自适应网格预览窗口列表。
 */
export function computeAutofitPreview(
  selected: readonly DisplayProfile[],
  layout: LayoutSettings,
  opts: ResolvedGridOptions,
  work: { width: number; height: number },
): PreviewWindow[] {
  const columns = layout.columns;
  const rows = Math.max(1, Math.ceil(selected.length / columns));
  const usableW = Math.max(1, work.width - 2 * layout.margin);
  const usableH = Math.max(1, work.height - 2 * layout.margin);
  return selected.map((item, index) => {
    const bl = item.borderLeft ?? 0;
    const br = item.borderRight ?? 0;
    const bt = item.borderTop ?? 0;
    const bb = item.borderBottom ?? 0;
    const extraW = Math.max(0, item.width - (item.clientWidth ?? item.width));
    const extraH = Math.max(0, item.height - (item.clientHeight ?? item.height));
    const col = index % columns;
    const row = Math.floor(index / columns);
    const [sl, sr] = slotSpan(layout.margin, usableW, columns, layout.gap, col);
    const [st, sb] = slotSpan(layout.margin, usableH, rows, layout.gap, row);
    const [hLeft, hRight] = autofitHorizontalInsets(
      col,
      columns,
      bl,
      br,
      layout.gap,
      layout.margin,
    );
    const vInset = autofitVerticalInset(row, rows, bt, bb, layout.gap, layout.margin);
    const availCw = sr - sl - Math.max(0, extraW - hLeft - hRight);
    const availCh = sb - st - Math.max(0, extraH - vInset);
    const cellTooSmall = availCw < 320 || availCh < 200;
    const safeCw = Math.max(320, availCw);
    const safeCh = Math.max(200, availCh);
    let cw = safeCw;
    let ch = safeCh;
    if (opts.keepAspect) {
      if (safeCw * 9 <= safeCh * 16) {
        ch = Math.max(200, Math.min(safeCh, Math.trunc((safeCw * 9 + 8) / 16)));
      } else {
        cw = Math.max(320, Math.min(safeCw, Math.trunc((safeCh * 16 + 4) / 9)));
      }
    }
    const width = cw + extraW;
    const height = ch + extraH;
    const visW = width - hLeft - hRight;
    const visH = height - vInset;
    const visX = alignInSpan(sl, sr, visW, opts.alignX);
    const visY = alignInSpan(st, sb, visH, opts.alignY);
    return {
      id: item.id,
      title: item.display,
      width,
      height,
      clientWidth: cw,
      clientHeight: ch,
      borderLeft: bl,
      borderRight: br,
      borderTop: bt,
      borderBottom: bb,
      x: visX - hLeft,
      y: Math.max(layout.margin, visY),
      cellTooSmall,
    };
  });
}
