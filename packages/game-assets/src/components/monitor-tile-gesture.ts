/** @file MonitorLayoutCanvas 拖拽与缩放手势的纯帧推进计算。 */
import type {
  MonitorWorkArea,
  WindowInsetBorders,
  WindowTileRect,
} from "./monitor-layout-types.ts";
import {
  clampResizedDimensions,
  defaultSnapMove,
  type LiveTileGesture,
} from "./monitor-tile-snap.ts";

/** 携带完整可交互几何坐标的窗口磁贴类型。 */
export type PositionedWindowTileRect = WindowTileRect & {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
};
/** 校验磁贴是否仍携带有限正数像素几何坐标。 */
export function hasTileGeometry(
  tile: WindowTileRect | undefined,
): tile is PositionedWindowTileRect {
  return (
    tile !== undefined &&
    typeof tile.x === "number" &&
    Number.isFinite(tile.x) &&
    typeof tile.y === "number" &&
    Number.isFinite(tile.y) &&
    typeof tile.width === "number" &&
    Number.isFinite(tile.width) &&
    tile.width > 0 &&
    typeof tile.height === "number" &&
    Number.isFinite(tile.height) &&
    tile.height > 0
  );
}
/** 校验当前活跃手势在配置快照下是否仍然有效（未禁用、对应回调仍存在且目标磁贴坐标完整）。 */
export function isGestureValidForConfig(
  gesture: LiveTileGesture | null,
  cfg: {
    readonly tiles: readonly WindowTileRect[];
    readonly disabled: boolean;
    readonly onMoveTile?: unknown;
    readonly onResizeTile?: unknown;
  },
): boolean {
  if (!gesture || cfg.disabled) return false;
  if (gesture.mode === "move" ? !cfg.onMoveTile : !cfg.onResizeTile) {
    return false;
  }
  return hasTileGeometry(cfg.tiles.find((item) => item.id === gesture.id));
}
/** 安全捕获指针句柄记录。 */
export interface CapturedPointerHandle {
  readonly el: HTMLElement;
  readonly pointerId: number;
}
/** 在异常隔离下尝试获取元素指针捕获。 */
export function tryCapturePointer(
  el: HTMLElement,
  pointerId: number,
): CapturedPointerHandle | null {
  try {
    el.setPointerCapture?.(pointerId);
    return { el, pointerId };
  } catch {
    return null;
  }
}
/** 在异常隔离下释放已记录的指针捕获。 */
export function safeReleasePointer(
  captured: CapturedPointerHandle | null,
): void {
  if (!captured) return;
  try {
    if (captured.el.hasPointerCapture?.(captured.pointerId) ?? true) {
      captured.el.releasePointerCapture?.(captured.pointerId);
    }
  } catch {
    /* 节点已脱离文档或指针会话已失效时静默忽略 DOMException */
  }
}
/** 绑定活跃手势期间的 window 级指针与失焦兜底监听，返回解绑清理函数。 */
export function bindGestureWindowListeners(
  matchesPointer: (pointerId: number) => boolean,
  onMove: (clientX: number, clientY: number) => void,
  onFinish: (commit: boolean) => void,
): () => void {
  const handleMove = (e: PointerEvent) =>
    matchesPointer(e.pointerId) && onMove(e.clientX, e.clientY);
  const handleUp = (e: PointerEvent) =>
    matchesPointer(e.pointerId) && onFinish(true);
  const handleCancel = (e: PointerEvent) =>
    matchesPointer(e.pointerId) && onFinish(false);
  const handleBlur = () => onFinish(false);
  window.addEventListener("pointermove", handleMove);
  window.addEventListener("pointerup", handleUp);
  window.addEventListener("pointercancel", handleCancel);
  window.addEventListener("blur", handleBlur);
  return () => {
    window.removeEventListener("pointermove", handleMove);
    window.removeEventListener("pointerup", handleUp);
    window.removeEventListener("pointercancel", handleCancel);
    window.removeEventListener("blur", handleBlur);
  };
}
/** 构造拖拽或缩放起点手势快照。 */
export function createInitialTileGesture(
  tile: PositionedWindowTileRect,
  mode: "move" | "resize",
  pointerId: number,
  clientX: number,
  clientY: number,
): LiveTileGesture {
  return {
    id: tile.id,
    mode,
    x: tile.x,
    y: tile.y,
    width: tile.width,
    height: tile.height,
    pointerId,
    startX: clientX,
    startY: clientY,
    originX: tile.x,
    originY: tile.y,
    originW: tile.width,
    originH: tile.height,
    moved: false,
  };
}

/** 根据最新指针客户端坐标计算下一帧拖拽或缩放手势状态。 */
export function advanceTileGesture(params: {
  readonly current: LiveTileGesture;
  readonly clientX: number;
  readonly clientY: number;
  readonly rect: { readonly width: number; readonly height: number };
  readonly workArea: MonitorWorkArea;
  readonly tiles: readonly WindowTileRect[];
  readonly insetBorders?: Partial<WindowInsetBorders>;
  readonly minTileWidth: number;
  readonly minTileHeight: number;
  readonly resizeAspectRatio?: number;
  readonly snapMove?: (
    id: string,
    x: number,
    y: number,
    tiles: readonly WindowTileRect[],
  ) => { readonly x: number; readonly y: number };
}): LiveTileGesture | null {
  const { current, clientX, clientY, rect, workArea, tiles, insetBorders } =
    params;
  const tile = tiles.find((item) => item.id === current.id);
  if (!hasTileGeometry(tile)) return null;
  const dx = ((clientX - current.startX) / rect.width) * workArea.width;
  const dy = ((clientY - current.startY) / rect.height) * workArea.height;
  if (current.mode === "move") {
    const snapped = params.snapMove
      ? params.snapMove(
          tile.id,
          current.originX + dx,
          current.originY + dy,
          tiles,
        )
      : defaultSnapMove(
          tile,
          current.originX + dx,
          current.originY + dy,
          workArea,
          tiles,
          insetBorders,
        );
    return {
      ...current,
      x: snapped.x,
      y: snapped.y,
      moved:
        current.moved ||
        Math.abs(clientX - current.startX) > 1 ||
        Math.abs(clientY - current.startY) > 1,
    };
  }
  const nextSize = clampResizedDimensions({
    tile,
    originX: current.originX,
    originY: current.originY,
    originW: current.originW,
    originH: current.originH,
    dx,
    dy,
    workArea,
    defaultInsets: insetBorders,
    minTileWidth: params.minTileWidth,
    minTileHeight: params.minTileHeight,
    resizeAspectRatio: params.resizeAspectRatio,
  });
  return {
    ...current,
    width: nextSize.width,
    height: nextSize.height,
    moved: true,
  };
}
