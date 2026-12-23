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
  if (!tile) return null;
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
