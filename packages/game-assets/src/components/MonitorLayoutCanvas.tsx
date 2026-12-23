/** @file 多屏排布画布 MonitorLayoutCanvas：真实显示器比例、浅网格底纹、任务栏安全避让区、快捷版式胶囊及拖拽/缩放交互。 */
import { useMemo, useRef } from "react";
import { Card } from "@zaiji/ui";
import {
  applyLiveGesture,
  formatTaskbarReservedSummary,
  MonitorActualOutlines,
  MonitorTaskbarBand,
} from "./MonitorActualOutlines.tsx";
import {
  MonitorGridBackdrop,
  MonitorGuideColumns,
  MonitorHardwareShell,
} from "./MonitorChromeOverlays.tsx";
import {
  promoteActiveTile,
  resolveMonitorGeometry,
  resolveTileBoxes,
} from "./monitor-layout-geometry.ts";
import { MonitorLayoutHeader } from "./MonitorLayoutHeader.tsx";
import { MonitorLayoutTile } from "./MonitorLayoutTile.tsx";
import { MonitorTilePicker } from "./MonitorTilePicker.tsx";
import type { MonitorLayoutCanvasProps } from "./monitor-layout-types.ts";
import { useMonitorTileInteraction } from "./use-monitor-tile-interaction.ts";

export {
  DEFAULT_MONITOR_HEIGHT,
  DEFAULT_MONITOR_WIDTH,
} from "./monitor-layout-types.ts";
export type {
  MonitorActualOutline,
  MonitorLayoutCanvasProps,
  MonitorLayoutPreset,
  MonitorWorkArea,
  ResolvedMonitorGeometry,
  ResolvedTileBox,
  WindowInsetBorders,
  WindowTileRect,
} from "./monitor-layout-types.ts";
export {
  promoteActiveTile,
  resolveMonitorGeometry,
  resolveTileBoxes,
} from "./monitor-layout-geometry.ts";
export { MonitorTilePicker } from "./MonitorTilePicker.tsx";
export type {
  MonitorTilePickerItem,
  MonitorTilePickerProps,
} from "./MonitorTilePicker.tsx";

/** 渲染按真实显示器比例、任务栏安全避让区与可见内容区精确贴合的交互式多开窗口排布画布。 */
export function MonitorLayoutCanvas(props: MonitorLayoutCanvasProps) {
  const workRef = useRef<HTMLDivElement | null>(null);
  const disabled = props.disabled ?? false;
  const compact = props.compact ?? false;
  const geometry = resolveMonitorGeometry(
    props.screenWidth,
    props.screenHeight,
    props.workArea,
  );
  const reservedSummary = formatTaskbarReservedSummary(
    geometry.screenWidth,
    geometry.screenHeight,
    geometry.workArea,
  );
  const { gesture, startGesture, moveGesture, endGesture, cancelGesture } =
    useMonitorTileInteraction({
      workRef,
      workArea: geometry.workArea,
      tiles: props.tiles,
      insetBorders: props.insetBorders,
      disabled,
      minTileWidth: props.minTileWidth ?? 320,
      minTileHeight: props.minTileHeight ?? 200,
      resizeAspectRatio: props.resizeAspectRatio,
      onSelectTile: props.onSelectTile,
      onMoveTile: props.onMoveTile,
      onResizeTile: props.onResizeTile,
      snapMove: props.snapMove,
    });

  const liveTiles = useMemo(
    () => applyLiveGesture(props.tiles, gesture),
    [gesture, props.tiles],
  );
  const resolvedTiles = resolveTileBoxes(
    liveTiles,
    geometry.workArea,
    props.insetBorders,
    props.gap,
  );
  const tileById = useMemo(
    () => new Map(liveTiles.map((item) => [item.id, item])),
    [liveTiles],
  );
  const topId = gesture?.id ?? props.activeTileId;
  const orderedTiles = promoteActiveTile(resolvedTiles, topId);
  const selectedTile =
    (topId ? tileById.get(topId) : undefined) ?? liveTiles[0];
  const cardClassName = props.className
    ? `z-monitor-canvas ${props.className}`
    : "z-monitor-canvas";

  return (
    <Card className={cardClassName}>
      <MonitorLayoutHeader
        monitorName={props.monitorName}
        resolutionText={props.resolutionText}
        reservedSummary={reservedSummary}
        headerActions={props.headerActions}
        layoutPresets={props.layoutPresets}
        activePresetId={props.activePresetId}
        onSelectPreset={props.onSelectPreset}
        disabled={disabled}
        showSelectedInfo={props.showSelectedInfo ?? false}
        selectedTile={selectedTile}
      />
      {props.showTilePicker && (
        <MonitorTilePicker
          items={resolvedTiles}
          activeId={topId}
          showButtons
          onSelect={props.onSelectTile}
        />
      )}
      <MonitorHardwareShell showBezel={props.showBezel ?? false}>
        <div
          role="region"
          aria-label={
            props.stageAriaLabel ?? `${props.monitorName} 窗口排布预览`
          }
          className="z-monitor-stage"
          data-monitor-stage="true"
          data-screen-width={geometry.screenWidth}
          data-screen-height={geometry.screenHeight}
          data-aspect-ratio={geometry.aspectRatio}
          data-has-reserved={geometry.hasReservedArea ? "true" : "false"}
          style={{ aspectRatio: geometry.aspectRatio }}
        >
          {geometry.hasReservedArea && (
            <div
              className="z-monitor-reserved"
              data-monitor-reserved="true"
              aria-label="任务栏与系统保留区"
            />
          )}
          <MonitorTaskbarBand
            screenWidth={geometry.screenWidth}
            screenHeight={geometry.screenHeight}
            workArea={geometry.workArea}
            compact={compact}
          />
          <div
            ref={workRef}
            className="z-monitor-work-area"
            data-monitor-work-area="true"
            style={{
              left: `${geometry.workAreaPct.left}%`,
              top: `${geometry.workAreaPct.top}%`,
              width: `${geometry.workAreaPct.width}%`,
              height: `${geometry.workAreaPct.height}%`,
            }}
          >
            <MonitorGridBackdrop />
            <MonitorGuideColumns guideColumns={props.guideColumns} />
            {orderedTiles.map((box) => {
              const tile = tileById.get(box.id);
              if (!tile) return null;
              return (
                <MonitorLayoutTile
                  key={box.id}
                  box={box}
                  tile={tile}
                  active={box.id === topId}
                  dragging={gesture?.id === box.id}
                  compact={compact}
                  canMove={Boolean(props.onMoveTile)}
                  canResize={Boolean(props.onResizeTile)}
                  disabled={disabled}
                  onSelect={props.onSelectTile}
                  onStartGesture={startGesture}
                  onMoveGesture={moveGesture}
                  onEndGesture={endGesture}
                  onCancelGesture={cancelGesture}
                />
              );
            })}
            <MonitorActualOutlines
              outlines={props.actualOutlines}
              workArea={geometry.workArea}
            />
          </div>
        </div>
      </MonitorHardwareShell>
      {props.footerHint && (
        <p className="z-monitor-footer-hint">{props.footerHint}</p>
      )}
    </Card>
  );
}
