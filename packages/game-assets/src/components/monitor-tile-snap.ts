/** @file MonitorLayoutCanvas 窗口拖拽吸附、右下角缩放钳制与手势状态跃迁纯计算。 */
import type {
  MonitorWorkArea,
  WindowInsetBorders,
  WindowTileRect,
} from "./monitor-layout-types.ts";

/** 拖拽或缩放期间的实时临时几何状态。 */
export interface LiveTileGesture {
  readonly id: string;
  readonly mode: "move" | "resize";
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly pointerId: number;
  readonly startX: number;
  readonly startY: number;
  readonly originX: number;
  readonly originY: number;
  readonly originW: number;
  readonly originH: number;
  readonly moved: boolean;
}

/** 内置轻量边界与邻窗吸附阈值（像素）。 */
export const DEFAULT_SNAP_PX = 28;

/** 左右零间距重叠双方完整透明细边框（确保 4K 3×1280 严丝合缝铺满）；非零间距不重叠。
 * @param first 前一窗口透明边框厚度。
 * @param second 后一窗口透明边框厚度。
 * @param gap 窗口显式间距。
 * @returns 允许重叠的水平物理像素数。
 */
export function sharedHorizontalBorder(first = 0, second = 0, gap = 0): number {
  return gap === 0 ? Math.max(0, first + second) : 0;
}

/** 上下零间距仅共享 1 层透明细边框（取双方较小值），0px 侵占邻窗画面与标题栏；非零间距不重叠。
 * @param first 上方窗口透明底边框厚度。
 * @param second 下方窗口透明顶边框厚度。
 * @param gap 窗口显式间距。
 * @returns 允许重叠的垂直物理像素数。
 */
export function sharedVerticalBorder(first = 0, second = 0, gap = 0): number {
  return gap === 0 ? Math.max(0, Math.min(first, second)) : 0;
}

/** 合并窗口级与画布级不可见边框内缩像素。 */
export function resolveTileInsets(
  tile: WindowTileRect,
  defaultInsets?: Partial<WindowInsetBorders>,
): WindowInsetBorders {
  return {
    left: Math.max(0, tile.insetBorders?.left ?? defaultInsets?.left ?? 0),
    top: Math.max(0, tile.insetBorders?.top ?? defaultInsets?.top ?? 0),
    right: Math.max(0, tile.insetBorders?.right ?? defaultInsets?.right ?? 0),
    bottom: Math.max(
      0,
      tile.insetBorders?.bottom ?? defaultInsets?.bottom ?? 0,
    ),
  };
}

/** 轻量内置边界与邻窗边缘吸附算法（未传入宿主 snapMove 时使用）。 */
export function defaultSnapMove(
  tile: WindowTileRect,
  rawX: number,
  rawY: number,
  workArea: MonitorWorkArea,
  tiles: readonly WindowTileRect[],
  defaultInsets?: Partial<WindowInsetBorders>,
): { readonly x: number; readonly y: number } {
  const ins = resolveTileInsets(tile, defaultInsets);
  const w = tile.width ?? 0;
  const h = tile.height ?? 0;
  const minX = -ins.left;
  const maxX = Math.max(minX, workArea.width - w + ins.right);
  const minY = 0;
  const maxY = Math.max(minY, workArea.height - h + ins.bottom);
  let x = Math.max(minX, Math.min(maxX, rawX));
  let y = Math.max(minY, Math.min(maxY, rawY));
  if (Math.abs(x - minX) < DEFAULT_SNAP_PX) x = minX;
  else if (Math.abs(x - maxX) < DEFAULT_SNAP_PX) x = maxX;
  if (Math.abs(y - minY) < DEFAULT_SNAP_PX) y = minY;
  else if (Math.abs(y - maxY) < DEFAULT_SNAP_PX) y = maxY;
  for (const other of tiles) {
    if (
      other.id === tile.id ||
      other.x === undefined ||
      other.y === undefined ||
      other.width === undefined ||
      other.height === undefined
    ) {
      continue;
    }
    const oIns = resolveTileInsets(other, defaultInsets);
    const snapRight =
      other.x + other.width - sharedHorizontalBorder(oIns.right, ins.left);
    const snapLeft = other.x - w + sharedHorizontalBorder(ins.right, oIns.left);
    const snapBottom =
      other.y + other.height - sharedVerticalBorder(oIns.bottom, ins.top);
    const snapTop = other.y - h + sharedVerticalBorder(ins.bottom, oIns.top);
    if (Math.abs(x - snapRight) < DEFAULT_SNAP_PX) x = snapRight;
    else if (Math.abs(x - snapLeft) < DEFAULT_SNAP_PX) x = snapLeft;
    if (Math.abs(y - snapBottom) < DEFAULT_SNAP_PX) y = snapBottom;
    else if (Math.abs(y - snapTop) < DEFAULT_SNAP_PX) y = snapTop;
  }
  return {
    x: Math.round(Math.max(minX, Math.min(maxX, x))),
    y: Math.round(Math.max(minY, Math.min(maxY, y))),
  };
}

/** 计算拖拽右下角 ⤡ 缩放手柄后的合法外框宽高（支持可选宽高比锁定与工作区边缘吸附）。 */
export function clampResizedDimensions(params: {
  readonly tile: WindowTileRect;
  readonly originX: number;
  readonly originY: number;
  readonly originW: number;
  readonly originH: number;
  readonly dx: number;
  readonly dy: number;
  readonly workArea: MonitorWorkArea;
  readonly defaultInsets?: Partial<WindowInsetBorders>;
  readonly minTileWidth: number;
  readonly minTileHeight: number;
  readonly resizeAspectRatio?: number;
}): { readonly width: number; readonly height: number } {
  const {
    tile,
    originX,
    originY,
    originW,
    originH,
    dx,
    dy,
    workArea,
    defaultInsets,
    minTileWidth,
    minTileHeight,
    resizeAspectRatio,
  } = params;
  const ins = resolveTileInsets(tile, defaultInsets);
  const maxW = Math.max(minTileWidth, workArea.width - originX + ins.right);
  const maxH = Math.max(minTileHeight, workArea.height - originY + ins.bottom);
  let nextW = Math.max(minTileWidth, Math.min(maxW, originW + dx));
  let nextH = Math.max(minTileHeight, Math.min(maxH, originH + dy));
  if (resizeAspectRatio && resizeAspectRatio > 0) {
    const extraW = Math.max(0, originW - (tile.clientWidth ?? originW));
    const extraH = Math.max(0, originH - (tile.clientHeight ?? originH));
    const clientW = Math.max(320, nextW - extraW);
    const derivedClientH = Math.round(clientW / resizeAspectRatio);
    nextH = Math.max(minTileHeight, Math.min(maxH, derivedClientH + extraH));
    const clampedClientH = Math.max(200, nextH - extraH);
    nextW = Math.max(
      minTileWidth,
      Math.min(maxW, Math.round(clampedClientH * resizeAspectRatio) + extraW),
    );
  }
  if (Math.abs(nextW - maxW) < DEFAULT_SNAP_PX) nextW = maxW;
  if (Math.abs(nextH - maxH) < DEFAULT_SNAP_PX) nextH = maxH;
  return { width: Math.round(nextW), height: Math.round(nextH) };
}
