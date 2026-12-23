/** @file 整齐网格选项解析、一键预设配置与槽位划分基础数学（与 Rust 核心库同构）。 */
import type { GridAlign, GridStyle, LayoutSettings } from './layout-types';
import type { WindowProfile } from './window-types';

/** 归一化后的整齐网格选项。 */
export interface ResolvedGridOptions {
  readonly gridStyle: GridStyle;
  readonly alignX: GridAlign;
  readonly alignY: GridAlign;
  readonly keepAspect: boolean;
}

/** 预览输入窗口（带显示标题）。 */
export type DisplayProfile = WindowProfile & { readonly display: string };

/** 解析整齐网格选项；缺失字段回退旧版紧凑左上行为以保证老方案零变化。
 * @param layout 当前排列设置。
 * @returns 归一化后的整齐网格选项。
 */
export function resolveGridOptions(layout: LayoutSettings): ResolvedGridOptions {
  return {
    gridStyle: layout.gridStyle ?? 'compact',
    alignX: layout.alignX ?? 'start',
    alignY: layout.alignY ?? 'start',
    keepAspect: layout.keepAspect ?? true,
  };
}

/** 判断是否为旧版零留白零间距紧凑左上网格（沿用原有同排微调接缝算法）。
 * @param layout 当前排列设置。
 * @returns 是否满足旧版贴边紧排条件。
 */
export function isLegacyFlushGrid(layout: LayoutSettings): boolean {
  const opts = resolveGridOptions(layout);
  return (
    layout.mode === 'grid' &&
    opts.gridStyle === 'compact' &&
    opts.alignX === 'start' &&
    opts.alignY === 'start' &&
    layout.gap === 0 &&
    layout.margin === 0
  );
}

/** 与 Rust `slot_span` 完全同构的整数均分槽计算。
 * @param origin 起始偏移（通常为 margin）。
 * @param usable 可用总跨度。
 * @param count 均分槽数量。
 * @param gap 槽间像素间距。
 * @param index 目标槽下标。
 * @returns 该槽的 `[起始, 结束]` 像素区间。
 */
export function slotSpan(
  origin: number,
  usable: number,
  count: number,
  gap: number,
  index: number,
): readonly [number, number] {
  const n = Math.max(1, count);
  const space = Math.max(n, usable - (n - 1) * gap);
  const left = origin + index * gap + Math.trunc((space * index) / n);
  const right = origin + index * gap + Math.trunc((space * (index + 1)) / n);
  return [left, right];
}

/** 按对齐方向将可见段放入槽区间。
 * @param slotLeft 槽左/上边界。
 * @param slotRight 槽右/下边界。
 * @param size 可见尺寸。
 * @param align 对齐方向。
 * @returns 对齐后的起点坐标。
 */
export function alignInSpan(
  slotLeft: number,
  slotRight: number,
  size: number,
  align: GridAlign,
): number {
  const span = slotRight - slotLeft;
  if (align === 'center') return slotLeft + Math.trunc((span - size) / 2);
  if (align === 'end') return slotRight - size;
  return slotLeft;
}

/** 计算预览画布中的均分列参考虚线 X 坐标（相对工作区）。
 * @param layout 当前排列设置。
 * @param work 目标显示器工作区尺寸。
 * @returns 分列参考线 X 坐标列表。
 */
export function gridColumnGuides(
  layout: LayoutSettings,
  work?: { width: number; height: number },
): number[] {
  if (!work || layout.mode !== 'grid' || layout.columns <= 1) return [];
  const { gridStyle } = resolveGridOptions(layout);
  if (gridStyle !== 'columns' && gridStyle !== 'autofit') return [];
  const usableW = Math.max(1, work.width - 2 * layout.margin);
  const guides: number[] = [];
  for (let col = 1; col < layout.columns; col += 1) {
    const [left] = slotSpan(layout.margin, usableW, layout.columns, layout.gap, col);
    guides.push(left - Math.trunc(layout.gap / 2));
  }
  return guides;
}
