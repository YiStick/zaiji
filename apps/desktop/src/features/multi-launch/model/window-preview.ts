/** @file 计算完整窗口的计划布局或实际布局，统一细边框、标题栏与工作区坐标。 */
import { resolveCustom } from './custom-window-positions';
import { computeGridPreview, isLegacyFlushGrid } from './grid-preview';
import type { Geometry, LayoutSettings } from './layout-types';
import { fitHorizontalEdges } from './window-edge-positions';
import type { WindowProfile } from './window-types';

/** 一块可拖动预览，尺寸包含标题栏。 */
export interface PreviewWindow {
  /** 稳定标识及显示标题。 */ id: string;
  title: string;
  /** 相对工作区的完整窗口边界。 */ x: number;
  y: number;
  width: number;
  height: number;
  /** 设定客户区，与用于排列的完整外框尺寸分开。 */ clientWidth?: number;
  clientHeight?: number;
  /** 可共享的细边框及无法安全排布的状态。 */ borderLeft: number;
  borderRight: number;
  borderTop: number;
  borderBottom: number;
  conflict?: boolean;
  /** 均分列槽下窗口宽度超过单列宽度，可能与相邻列局部重叠。 */ oversizedColumn?: boolean;
  /** 自适应网格下单元格尺寸不足最小合法窗口（320×200）。 */ cellTooSmall?: boolean;
}

/** 按当前排列模式校验生效参数，未生效的禁用字段不阻断预览。
 * @param layout 当前排列参数。
 * @returns 生效参数均在合法范围内返回真。
 */
function isValidModeLayout(layout: LayoutSettings): boolean {
  if (layout.mode === 'custom') return true;
  if (
    !Number.isInteger(layout.gap) ||
    layout.gap < 0 ||
    layout.gap > 200 ||
    !Number.isInteger(layout.margin) ||
    layout.margin < 0 ||
    layout.margin > 500
  )
    return false;
  if (layout.mode === 'grid') {
    return Number.isInteger(layout.columns) && layout.columns >= 1 && layout.columns <= 50;
  }
  return layout.mode === 'cascade';
}

/** 计算自定义模式下的安全坐标，小屏钳制不推成负越界并避免多窗完全叠在同一角。
 * @param item 窗口配置与可见外框。
 * @param borderLeft 左侧细边框。
 * @param borderRight 右侧细边框。
 * @param borderBottom 底部细边框。
 * @param work 工作区尺寸。
 * @param placed 先前已放置的窗口列表。
 * @returns 相对工作区坐标。
 */
function resolveCustomOrigin(
  item: { x: number; y: number; width: number; height: number },
  borderLeft: number,
  borderRight: number,
  borderBottom: number,
  work: { width: number; height: number } | undefined,
  placed: readonly PreviewWindow[],
): { x: number; y: number } {
  if (!work) return { x: item.x, y: item.y };
  const minX = -borderLeft;
  const minY = 0;
  const maxX = Math.max(minX, work.width - item.width + borderRight);
  const maxY = Math.max(minY, work.height - item.height + borderBottom);
  let x = Math.min(item.x, maxX);
  let y = Math.min(item.y, maxY);
  const clampedX = item.x > maxX;
  const clampedY = item.y > maxY;
  if (clampedX || clampedY) {
    while (placed.some((other) => other.x === x && other.y === y)) {
      const nextX = clampedX && x > minX ? Math.max(minX, x - 32) : x;
      const nextY = clampedY && y > minY ? Math.max(minY, y - 32) : y;
      const [nx, ny] =
        nextX === x && nextY === y
          ? [Math.max(minX, x - 32), Math.max(minY, y - 32)]
          : [nextX, nextY];
      if (nx === x && ny === y) break;
      x = nx;
      y = ny;
    }
  }
  return { x, y };
}

/** 根据实测完整窗口尺寸计算排列，实际位置视图保持系统原始位置。
 * @param profiles 包含已勾选项的窗口配置。
 * @param layout 排列方式、列数和间距。
 * @param work 工作区及全局原点。
 * @param actual 提供时显示操作系统的真实位置。
 * @returns 参与预览的矩形及冲突状态。
 */
export function previewWindows(
  profiles: WindowProfile[],
  layout: LayoutSettings,
  work?: { width: number; height: number; left?: number; top?: number; id?: string },
  actual?: Record<string, Geometry>,
): PreviewWindow[] {
  if (!isValidModeLayout(layout)) return [];
  /** 保留完整配置的编号，再筛选勾选窗口。 */
  const selected = profiles
    .map((profile, index) => ({
      ...profile,
      display: profile.title.trim() || `阴阳师 ${String(index + 1).padStart(2, '0')}`,
    }))
    .filter((profile) => profile.selected);
  const result: PreviewWindow[] =
    layout.mode === 'grid' ? computeGridPreview(selected, layout, work) : [];
  if (layout.mode !== 'grid') {
    let cascadeColX = layout.margin;
    let cascadeStep = 0;
    for (const [index, item] of selected.entries()) {
      const borderLeft = item.borderLeft ?? 0;
      const borderRight = item.borderRight ?? 0;
      const borderTop = item.borderTop ?? 0;
      const borderBottom = item.borderBottom ?? 0;
      let position = { x: layout.margin, y: layout.margin };
      if (layout.mode === 'cascade') {
        const step = 32 + layout.gap;
        const originX = layout.margin - (layout.margin === 0 ? borderLeft : 0);
        const topStart = layout.margin;
        if (index === 0) cascadeColX = originX;
        const maxRight = work
          ? work.width - layout.margin + (layout.margin === 0 ? borderRight : 0)
          : Number.POSITIVE_INFINITY;
        const maxBottom = work
          ? work.height - layout.margin + (layout.margin === 0 ? borderBottom : 0)
          : Number.POSITIVE_INFINITY;
        let cx = cascadeColX + cascadeStep * step;
        let cy = topStart + cascadeStep * step;
        if (cascadeStep > 0 && (cy + item.height > maxBottom || cx + item.width > maxRight)) {
          cascadeColX = cx + item.width <= maxRight && cy + item.height > maxBottom ? cx : originX;
          cascadeStep = 0;
          cx = cascadeColX;
          cy = topStart;
        }
        position = { x: cx, y: cy };
        cascadeStep += 1;
      } else {
        position = resolveCustomOrigin(item, borderLeft, borderRight, borderBottom, work, result);
      }
      result.push({
        id: item.id,
        title: item.display,
        width: item.width,
        height: item.height,
        clientWidth: item.clientWidth ?? item.width,
        clientHeight: item.clientHeight ?? item.height,
        borderLeft,
        borderRight,
        borderTop,
        borderBottom,
        ...position,
      });
    }
  }
  /** 自定义计划只贴齐细边框接缝并保留画面重叠，空实测表同样使用完整计划。 */
  const resolved =
    layout.mode === 'custom' ? resolveCustom(fitHorizontalEdges(result, work), work) : result;
  const planned =
    layout.mode === 'custom' || isLegacyFlushGrid(layout)
      ? fitHorizontalEdges(resolved, work)
      : resolved;
  return planned
    .filter(
      (item) =>
        !actual?.[item.id]?.monitor_id || !work?.id || actual[item.id].monitor_id === work.id,
    )
    .map((item) => {
      const measured = actual?.[item.id];
      return measured
        ? {
            ...item,
            x: measured.left - (work?.left ?? 0),
            y: measured.top - (work?.top ?? 0),
            width: measured.width,
            height: measured.height,
            /** 实测仅展示系统事实，不继承计划位置的冲突标记。 */
            conflict: false,
          }
        : item;
    });
}
