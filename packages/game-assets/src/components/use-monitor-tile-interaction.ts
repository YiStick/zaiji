/** @file MonitorLayoutCanvas 指针交互钩子：支持小窗口自由拖拽吸附、置顶不中断拖拽与右下角 ⤡ 手柄实时缩放。 */
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from "react";
import type {
  MonitorLayoutCanvasProps,
  MonitorWorkArea,
  WindowInsetBorders,
  WindowTileRect,
} from "./monitor-layout-types.ts";
import {
  advanceTileGesture,
  bindGestureWindowListeners,
  createInitialTileGesture,
  hasTileGeometry,
  isGestureValidForConfig,
  safeReleasePointer,
  tryCapturePointer,
  type CapturedPointerHandle,
} from "./monitor-tile-gesture.ts";
import type { LiveTileGesture } from "./monitor-tile-snap.ts";

export type { LiveTileGesture } from "./monitor-tile-snap.ts";

/** 交互钩子参数。 */
interface UseMonitorTileInteractionArgs {
  readonly workRef: RefObject<HTMLDivElement | null>;
  readonly workArea: MonitorWorkArea;
  readonly tiles: readonly WindowTileRect[];
  readonly insetBorders?: Partial<WindowInsetBorders>;
  readonly disabled: boolean;
  readonly minTileWidth: number;
  readonly minTileHeight: number;
  readonly resizeAspectRatio?: number;
  readonly onSelectTile?: (id: string) => void;
  readonly onMoveTile?: (id: string, x: number, y: number) => void;
  readonly onResizeTile?: (id: string, width: number, height: number) => void;
  readonly snapMove?: MonitorLayoutCanvasProps["snapMove"];
}
/** 管理 MonitorLayoutCanvas 窗口卡片的拖拽排布与右下角缩放手势（带 window 级兜底监听防置顶重排断拖）。 */
export function useMonitorTileInteraction(args: UseMonitorTileInteractionArgs) {
  const [gesture, setGesture] = useState<LiveTileGesture | null>(null);
  const gestureRef = useRef<LiveTileGesture | null>(null);
  const capturedRef = useRef<CapturedPointerHandle | null>(null);
  const latestRef = useRef(args);
  latestRef.current = args;
  const releaseCapturedPointer = useCallback((): void => {
    const captured = capturedRef.current;
    capturedRef.current = null;
    safeReleasePointer(captured);
  }, []);
  const finishGesture = useCallback(
    (commit: boolean): void => {
      releaseCapturedPointer();
      const current = gestureRef.current;
      if (!current) return;
      gestureRef.current = null;
      setGesture(null);
      const cfg = latestRef.current;
      if (!commit || !current.moved || !isGestureValidForConfig(current, cfg)) {
        return;
      }
      if (current.mode === "move") {
        cfg.onMoveTile?.(current.id, current.x, current.y);
      } else {
        cfg.onResizeTile?.(current.id, current.width, current.height);
      }
    },
    [releaseCapturedPointer],
  );
  const applyPointerMove = useCallback(
    (clientX: number, clientY: number): void => {
      const current = gestureRef.current;
      const cfg = latestRef.current;
      if (!current) return;
      if (!isGestureValidForConfig(current, cfg)) {
        finishGesture(false);
        return;
      }
      const rect = cfg.workRef.current?.getBoundingClientRect();
      if (!rect || rect.width <= 0 || rect.height <= 0) return;
      const next = advanceTileGesture({
        current,
        clientX,
        clientY,
        rect,
        workArea: cfg.workArea,
        tiles: cfg.tiles,
        insetBorders: cfg.insetBorders,
        minTileWidth: cfg.minTileWidth,
        minTileHeight: cfg.minTileHeight,
        resizeAspectRatio: cfg.resizeAspectRatio,
        snapMove: cfg.snapMove,
      });
      if (!next) {
        finishGesture(false);
        return;
      }
      gestureRef.current = next;
      setGesture(next);
    },
    [finishGesture],
  );
  const [hasMoveCb, hasResizeCb] = [
    Boolean(args.onMoveTile),
    Boolean(args.onResizeTile),
  ];
  useEffect(() => {
    const valid = isGestureValidForConfig(gestureRef.current, {
      tiles: args.tiles,
      disabled: args.disabled,
      onMoveTile: hasMoveCb,
      onResizeTile: hasResizeCb,
    });
    if (gestureRef.current && !valid) finishGesture(false);
  }, [args.disabled, args.tiles, hasMoveCb, hasResizeCb, finishGesture]);
  useEffect(
    () => () => {
      gestureRef.current = null;
      releaseCapturedPointer();
    },
    [releaseCapturedPointer],
  );
  const activeGestureId = gesture?.id ?? null;
  useEffect(() => {
    if (!activeGestureId) return;
    return bindGestureWindowListeners(
      (pid) => pid === gestureRef.current?.pointerId,
      applyPointerMove,
      finishGesture,
    );
  }, [activeGestureId, applyPointerMove, finishGesture]);
  function startGesture(
    event: ReactPointerEvent<HTMLElement>,
    tile: WindowTileRect,
    mode: "move" | "resize",
  ): void {
    if (event.button !== 0 && event.pointerType === "mouse") return;
    const cfg = latestRef.current;
    if (
      isGestureValidForConfig(gestureRef.current, cfg) &&
      gestureRef.current?.pointerId !== event.pointerId
    )
      return;
    const baseTile = cfg.tiles.find((item) => item.id === tile.id) ?? tile;
    cfg.onSelectTile?.(baseTile.id);
    if (
      cfg.disabled ||
      (mode === "move" && !cfg.onMoveTile) ||
      (mode === "resize" && !cfg.onResizeTile) ||
      !hasTileGeometry(baseTile)
    )
      return;
    event.preventDefault();
    event.stopPropagation();
    releaseCapturedPointer();
    capturedRef.current = tryCapturePointer(
      event.currentTarget,
      event.pointerId,
    );
    const next = createInitialTileGesture(
      baseTile,
      mode,
      event.pointerId,
      event.clientX,
      event.clientY,
    );
    gestureRef.current = next;
    setGesture(next);
  }
  function moveGesture(event: ReactPointerEvent<HTMLElement>): void {
    if (event.pointerId !== gestureRef.current?.pointerId) return;
    event.stopPropagation();
    applyPointerMove(event.clientX, event.clientY);
  }
  function endGesture(event: ReactPointerEvent<HTMLElement>): void {
    if (event.pointerId !== gestureRef.current?.pointerId) return;
    event.stopPropagation();
    finishGesture(true);
  }
  function cancelGesture(event?: { readonly pointerId?: number }): void {
    if (
      event?.pointerId === undefined ||
      event.pointerId === gestureRef.current?.pointerId
    )
      finishGesture(false);
  }
  return {
    gesture: isGestureValidForConfig(gesture, args) ? gesture : null,
    startGesture,
    moveGesture,
    endGesture,
    cancelGesture,
  };
}
