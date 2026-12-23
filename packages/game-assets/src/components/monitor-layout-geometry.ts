/** @file 多屏排布画布 MonitorLayoutCanvas 的工作区裁切、DWM 可见内缩与瓦片百分比换算。 */
import {
  resolveTileSeams,
  type VisibleTilePercentRect,
} from "./monitor-layout-seams.ts";
import {
  DEFAULT_MONITOR_HEIGHT,
  DEFAULT_MONITOR_WIDTH,
  type MonitorWorkArea,
  type ResolvedMonitorGeometry,
  type ResolvedTileBox,
  type WindowInsetBorders,
  type WindowTileRect,
} from "./monitor-layout-types.ts";

/** 将百分比值保留 4 位小数，消除浮点尾差。 */
function roundPct(value: number): number {
  return Number(value.toFixed(4));
}

/** 校验正数维度，非法或非正时回退至默认值。 */
function toPositiveDimension(
  value: number | undefined,
  fallback: number,
): number {
  return value !== undefined && Number.isFinite(value) && value > 0
    ? value
    : fallback;
}

/** 校验非负像素值，非法或负值归一为 0。 */
function toNonNegative(value: number | undefined): number {
  return value !== undefined && Number.isFinite(value) && value > 0 ? value : 0;
}

/** 合并窗口级与画布级不可见边框内缩像素。 */
function resolveInsets(
  tileInsets?: Partial<WindowInsetBorders>,
  defaultInsets?: Partial<WindowInsetBorders>,
): WindowInsetBorders {
  return {
    left: toNonNegative(tileInsets?.left ?? defaultInsets?.left),
    top: toNonNegative(tileInsets?.top ?? defaultInsets?.top),
    right: toNonNegative(tileInsets?.right ?? defaultInsets?.right),
    bottom: toNonNegative(tileInsets?.bottom ?? defaultInsets?.bottom),
  };
}

/** 将单个窗口节点换算为相对工作区的可见百分比矩形（自动剥离不可见 DWM 外框）。 */
function toVisiblePercentRect(
  tile: WindowTileRect,
  workArea: MonitorWorkArea,
  defaultInsets?: Partial<WindowInsetBorders>,
): VisibleTilePercentRect {
  const insets = resolveInsets(tile.insetBorders, defaultInsets);
  const hasInset =
    insets.left > 0 || insets.top > 0 || insets.right > 0 || insets.bottom > 0;
  if (
    tile.x !== undefined &&
    tile.y !== undefined &&
    tile.width !== undefined &&
    tile.height !== undefined
  ) {
    const visX = tile.x + insets.left;
    const visY = tile.y + insets.top;
    const visW = Math.max(0, tile.width - insets.left - insets.right);
    const visH = Math.max(0, tile.height - insets.top - insets.bottom);
    return {
      id: tile.id,
      label: tile.label,
      leftPct: roundPct((visX / workArea.width) * 100),
      topPct: roundPct((visY / workArea.height) * 100),
      widthPct: roundPct((visW / workArea.width) * 100),
      heightPct: roundPct((visH / workArea.height) * 100),
    };
  }
  const rawLeft = tile.xPct ?? 0;
  const rawTop = tile.yPct ?? 0;
  const rawWidth = Math.max(0, tile.wPct ?? 0);
  const rawHeight = Math.max(0, tile.hPct ?? 0);
  if (!hasInset) {
    return {
      id: tile.id,
      label: tile.label,
      leftPct: rawLeft,
      topPct: rawTop,
      widthPct: rawWidth,
      heightPct: rawHeight,
    };
  }
  const visX = (rawLeft / 100) * workArea.width + insets.left;
  const visY = (rawTop / 100) * workArea.height + insets.top;
  const visW = Math.max(
    0,
    (rawWidth / 100) * workArea.width - insets.left - insets.right,
  );
  const visH = Math.max(
    0,
    (rawHeight / 100) * workArea.height - insets.top - insets.bottom,
  );
  return {
    id: tile.id,
    label: tile.label,
    leftPct: roundPct((visX / workArea.width) * 100),
    topPct: roundPct((visY / workArea.height) * 100),
    widthPct: roundPct((visW / workArea.width) * 100),
    heightPct: roundPct((visH / workArea.height) * 100),
  };
}

/** 解析真实显示器宽高比与可用工作区占比，并识别任务栏系统保留带。 */
export function resolveMonitorGeometry(
  screenWidth?: number,
  screenHeight?: number,
  workArea?: MonitorWorkArea,
): ResolvedMonitorGeometry {
  const safeW = toPositiveDimension(screenWidth, DEFAULT_MONITOR_WIDTH);
  const safeH = toPositiveDimension(screenHeight, DEFAULT_MONITOR_HEIGHT);
  let resolvedWork: MonitorWorkArea = {
    x: 0,
    y: 0,
    width: safeW,
    height: safeH,
  };
  if (
    workArea &&
    Number.isFinite(workArea.width) &&
    workArea.width > 0 &&
    Number.isFinite(workArea.height) &&
    workArea.height > 0
  ) {
    const wx = Math.min(
      safeW,
      Math.max(0, Number.isFinite(workArea.x) ? workArea.x : 0),
    );
    const wy = Math.min(
      safeH,
      Math.max(0, Number.isFinite(workArea.y) ? workArea.y : 0),
    );
    const ww = Math.min(safeW - wx, workArea.width);
    const wh = Math.min(safeH - wy, workArea.height);
    if (ww > 0 && wh > 0) {
      resolvedWork = { x: wx, y: wy, width: ww, height: wh };
    }
  }
  const hasReservedArea =
    resolvedWork.x > 0 ||
    resolvedWork.y > 0 ||
    resolvedWork.width < safeW ||
    resolvedWork.height < safeH;
  return {
    screenWidth: safeW,
    screenHeight: safeH,
    aspectRatio: `${safeW} / ${safeH}`,
    workArea: resolvedWork,
    hasReservedArea,
    workAreaPct: {
      left: roundPct((resolvedWork.x / safeW) * 100),
      top: roundPct((resolvedWork.y / safeH) * 100),
      width: roundPct((resolvedWork.width / safeW) * 100),
      height: roundPct((resolvedWork.height / safeH) * 100),
    },
  };
}

/** 将窗口列表转换为剥离 DWM 不可见外框后的可见瓦片坐标，并计算单像素接缝折叠。 */
export function resolveTileBoxes(
  tiles: readonly WindowTileRect[],
  workArea: MonitorWorkArea,
  defaultInsets?: Partial<WindowInsetBorders>,
  gap?: number,
): ResolvedTileBox[] {
  const rects = tiles.map((tile) =>
    toVisiblePercentRect(tile, workArea, defaultInsets),
  );
  return resolveTileSeams(rects, gap);
}

/** 将当前选中或正在拖拽的窗口排至渲染列表末尾（SVG 与叠放画布末尾绘制在最上层），保持其余项相对顺序不变。 */
export function promoteActiveTile<T extends { readonly id: string }>(
  items: readonly T[],
  activeId?: string | null,
): T[] {
  if (!activeId) return [...items];
  const active: T[] = [];
  const rest: T[] = [];
  for (const item of items) {
    if (item.id === activeId) active.push(item);
    else rest.push(item);
  }
  return active.length ? [...rest, ...active] : [...items];
}
