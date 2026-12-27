/** @file MonitorLayoutCanvas 指针交互钩子：支持小窗口自由拖拽吸附、置顶不中断拖拽与右下角 ⤡ 手柄实时缩放。 */
import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from "react";
import type {
  MonitorWorkArea,
  WindowInsetBorders,
  WindowTileRect,
} from "./monitor-layout-types.ts";
import { advanceTileGesture } from "./monitor-tile-gesture.ts";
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
  readonly snapMove?: (
    id: string,
    x: number,
    y: number,
    tiles: readonly WindowTileRect[],
  ) => { readonly x: number; readonly y: number };
}

/** 管理 MonitorLayoutCanvas 窗口卡片的拖拽排布与右下角缩放手势（带 window 级兜底监听防置顶重排断拖）。 */
export function useMonitorTileInteraction(args: UseMonitorTileInteractionArgs) {
  const [gesture, setGesture] = useState<LiveTileGesture | null>(null);
  const gestureRef = useRef<LiveTileGesture | null>(null);
  const capturedRef = useRef<{
    readonly el: HTMLElement;
    readonly pointerId: number;
  } | null>(null);
  const latestRef = useRef(args);
  latestRef.current = args;

  function applyPointerMove(clientX: number, clientY: number): void {
    const current = gestureRef.current;
    const cfg = latestRef.current;
    if (!current) return;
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
    if (!next) return;
    gestureRef.current = next;
    setGesture(next);
  }

  function finishGesture(commit: boolean): void {
    const captured = capturedRef.current;
    capturedRef.current = null;
    if (
      captured &&
      (captured.el.hasPointerCapture?.(captured.pointerId) ?? true)
    ) {
      captured.el.releasePointerCapture?.(captured.pointerId);
    }
    const current = gestureRef.current;
    if (!current) return;
    gestureRef.current = null;
    setGesture(null);
    if (!commit || !current.moved) return;
    if (current.mode === "move") {
      latestRef.current.onMoveTile?.(current.id, current.x, current.y);
    } else {
      latestRef.current.onResizeTile?.(
        current.id,
        current.width,
        current.height,
      );
    }
  }

  useEffect(() => {
    if (args.disabled && gestureRef.current) finishGesture(false);
  }, [args.disabled]);

  const activeGestureId = gesture?.id ?? null;
  useEffect(() => {
    if (!activeGestureId) return;
    const onWinMove = (e: PointerEvent) => {
      if (e.pointerId === gestureRef.current?.pointerId) {
        applyPointerMove(e.clientX, e.clientY);
      }
    };
    const onWinUp = (e: PointerEvent) => {
      if (e.pointerId === gestureRef.current?.pointerId) finishGesture(true);
    };
    const onWinCancel = (e: PointerEvent) => {
      if (e.pointerId === gestureRef.current?.pointerId) finishGesture(false);
    };
    const onWinBlur = () => finishGesture(false);
    window.addEventListener("pointermove", onWinMove);
    window.addEventListener("pointerup", onWinUp);
    window.addEventListener("pointercancel", onWinCancel);
    window.addEventListener("blur", onWinBlur);
    return () => {
      window.removeEventListener("pointermove", onWinMove);
      window.removeEventListener("pointerup", onWinUp);
      window.removeEventListener("pointercancel", onWinCancel);
      window.removeEventListener("blur", onWinBlur);
    };
  }, [activeGestureId]);

  function startGesture(
    event: ReactPointerEvent<HTMLElement>,
    tile: WindowTileRect,
    mode: "move" | "resize",
  ): void {
    if (event.button !== 0 && event.pointerType === "mouse") return;
    const cfg = latestRef.current;
    cfg.onSelectTile?.(tile.id);
    if (
      cfg.disabled ||
      (mode === "move" && !cfg.onMoveTile) ||
      (mode === "resize" && !cfg.onResizeTile) ||
      tile.x === undefined ||
      tile.y === undefined ||
      tile.width === undefined ||
      tile.height === undefined
    ) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    capturedRef.current = {
      el: event.currentTarget,
      pointerId: event.pointerId,
    };
    const next: LiveTileGesture = {
      id: tile.id,
      mode,
      x: tile.x,
      y: tile.y,
      width: tile.width,
      height: tile.height,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: tile.x,
      originY: tile.y,
      originW: tile.width,
      originH: tile.height,
      moved: false,
    };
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

  return {
    gesture,
    startGesture,
    moveGesture,
    endGesture,
    cancelGesture: () => finishGesture(false),
  };
}
