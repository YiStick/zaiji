/** @file MonitorLayoutCanvas 实测窗口虚线叠层、任务栏避让带与拖拽实时瓦片合成辅助。 */
import type {
  MonitorActualOutline,
  MonitorWorkArea,
  WindowTileRect,
} from "./monitor-layout-types.ts";
import type { LiveTileGesture } from "./use-monitor-tile-interaction.ts";

/** 将进行中的拖拽/缩放手势实时叠加到瓦片列表，同步更新客户区宽高显示。 */
export function applyLiveGesture(
  tiles: readonly WindowTileRect[],
  gesture: LiveTileGesture | null,
): readonly WindowTileRect[] {
  if (!gesture) return tiles;
  return tiles.map((tile) => {
    if (tile.id !== gesture.id) return tile;
    const extraW =
      tile.width !== undefined && tile.clientWidth !== undefined
        ? Math.max(0, tile.width - tile.clientWidth)
        : 0;
    const extraH =
      tile.height !== undefined && tile.clientHeight !== undefined
        ? Math.max(0, tile.height - tile.clientHeight)
        : 0;
    return {
      ...tile,
      x: gesture.x,
      y: gesture.y,
      width: gesture.width,
      height: gesture.height,
      ...(tile.clientWidth !== undefined
        ? { clientWidth: Math.max(1, gesture.width - extraW) }
        : {}),
      ...(tile.clientHeight !== undefined
        ? { clientHeight: Math.max(1, gesture.height - extraH) }
        : {}),
    };
  });
}

/** 渲染运行中窗口的实测外框虚线叠层（剥离不可见 DWM 边框）。 */
export function MonitorActualOutlines({
  outlines,
  workArea,
}: {
  readonly outlines?: readonly MonitorActualOutline[];
  readonly workArea: MonitorWorkArea;
}) {
  if (!outlines || outlines.length === 0) return null;
  return (
    <>
      {outlines.map((outline) => {
        const ins = outline.insetBorders;
        const left = outline.x + (ins?.left ?? 0);
        const top = outline.y + (ins?.top ?? 0);
        const w = Math.max(
          0,
          outline.width - (ins?.left ?? 0) - (ins?.right ?? 0),
        );
        const h = Math.max(
          0,
          outline.height - (ins?.top ?? 0) - (ins?.bottom ?? 0),
        );
        return (
          <div
            key={`actual-${outline.id}`}
            className="z-monitor-actual-outline"
            data-actual-window={outline.id}
            aria-hidden="true"
            style={{
              left: `${(left / workArea.width) * 100}%`,
              top: `${(top / workArea.height) * 100}%`,
              width: `${(w / workArea.width) * 100}%`,
              height: `${(h / workArea.height) * 100}%`,
            }}
          />
        );
      })}
    </>
  );
}

export {
  formatTaskbarReservedSummary,
  MonitorTaskbarBand,
  resolveTaskbarBands,
} from "./MonitorTaskbarBand.tsx";
export type {
  TaskbarBandGeometry,
  TaskbarEdge,
} from "./MonitorTaskbarBand.tsx";
