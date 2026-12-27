/** @file 基于原生 Pointer Events 的丝滑 FLIP 拖拽排序 Hook（支持单列/多列 Grid 让位与浮空归位）。 */
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  buildSortableItemStyle,
  computeSortableDisplacements,
  prefersReducedSortableMotion,
} from "./pointer-sortable-geometry.ts";
import { startSortablePointerSession } from "./pointer-sortable-session.ts";
import type {
  PointerSortableActiveDrag,
  PointerSortableHandleProps,
  PointerSortableItemProps,
  PointerSortableResult,
  SortableDisplacement,
  SortableRect,
  UsePointerSortableOptions,
} from "./pointer-sortable-types.ts";

export type {
  PointerSortableActiveDrag,
  PointerSortableHandleProps,
  PointerSortableItemProps,
  PointerSortableResult,
  SortableDisplacement,
  SortableRect,
  UsePointerSortableOptions,
} from "./pointer-sortable-types.ts";

const EMPTY_DISPLACEMENTS: ReadonlyMap<string, SortableDisplacement> =
  new Map();

/**
 * 提供基于原生 Pointer Events 的 FLIP 平滑拖拽排序状态与浮空归位控制，不依赖 HTML5 draggable。
 * @param options 启用开关、阈值、可选有序 id 列表与重排回调。
 * @returns 拖拽/归位状态及 getHandleProps/getItemProps 绑定器。
 */
export function usePointerSortable({
  enabled = true,
  thresholdPx = 0,
  items,
  onReorder,
}: UsePointerSortableOptions): PointerSortableResult {
  const groupId = useId();
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const [activeDrag, setActiveDrag] =
    useState<PointerSortableActiveDrag | null>(null);
  const [settledId, setSettledId] = useState<string | null>(null);

  const onReorderRef = useRef(onReorder);
  onReorderRef.current = onReorder;
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const slotRectsRef = useRef<ReadonlyMap<string, SortableRect>>(new Map());
  const orderRef = useRef<readonly string[]>([]);
  const cleanupRef = useRef<(() => void) | null>(null);
  const timersRef = useRef<{ settle: number | null; settled: number | null }>({
    settle: null,
    settled: null,
  });

  const clearTimers = useCallback((): void => {
    if (timersRef.current.settle !== null) {
      window.clearTimeout(timersRef.current.settle);
      timersRef.current.settle = null;
    }
    if (timersRef.current.settled !== null) {
      window.clearTimeout(timersRef.current.settled);
      timersRef.current.settled = null;
    }
  }, []);

  useEffect(
    () => () => {
      cleanupRef.current?.();
      clearTimers();
    },
    [clearTimers],
  );

  useEffect(() => {
    if (enabled) return;
    if (cleanupRef.current) {
      cleanupRef.current();
      cleanupRef.current = null;
    }
    clearTimers();
    setDraggingId(null);
    setOverId(null);
    setActiveDrag(null);
    setSettledId(null);
  }, [clearTimers, enabled]);

  const startDrag = useCallback(
    (sourceId: string, event: ReactPointerEvent<HTMLElement>) => {
      if (!enabled || event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();
      cleanupRef.current?.();
      clearTimers();

      cleanupRef.current = startSortablePointerSession({
        groupId,
        sourceId,
        thresholdPx,
        event,
        getItems: () => itemsRef.current,
        onReorder: (src, tgt) => onReorderRef.current(src, tgt),
        onSnapshot: (rects, order) => {
          slotRectsRef.current = rects;
          orderRef.current = order;
        },
        onDraggingChange: setDraggingId,
        onOverChange: setOverId,
        onActiveDragChange: setActiveDrag,
        onSettledChange: setSettledId,
        scheduleSettle: (fn, ms) => {
          timersRef.current.settle = window.setTimeout(() => {
            timersRef.current.settle = null;
            fn();
          }, ms);
        },
        scheduleSettledClear: (fn, ms) => {
          timersRef.current.settled = window.setTimeout(() => {
            timersRef.current.settled = null;
            fn();
          }, ms);
        },
      });
    },
    [clearTimers, enabled, groupId, thresholdPx],
  );

  const displacements = useMemo(
    () =>
      draggingId
        ? computeSortableDisplacements(
            orderRef.current,
            slotRectsRef.current,
            draggingId,
            overId,
          )
        : EMPTY_DISPLACEMENTS,
    [draggingId, overId],
  );
  const reducedMotion = draggingId ? prefersReducedSortableMotion() : false;

  const getHandleProps = useCallback(
    (id: string): PointerSortableHandleProps => ({
      "data-sort-handle": id,
      onPointerDown: (event) => startDrag(id, event),
      onClick: (event) => event.stopPropagation(),
      style: {
        touchAction: "none",
        userSelect: "none",
        cursor: !enabled ? "default" : draggingId === id ? "grabbing" : "grab",
      },
    }),
    [draggingId, enabled, startDrag],
  );

  const getItemProps = useCallback(
    (id: string): PointerSortableItemProps => ({
      "data-sort-id": id,
      "data-sort-group": groupId,
      "data-dragging": draggingId === id ? "true" : undefined,
      "data-drag-over": overId === id && draggingId !== id ? "true" : undefined,
      "data-drag-settled": settledId === id ? "true" : undefined,
      style: buildSortableItemStyle(
        id,
        draggingId,
        displacements,
        reducedMotion,
      ),
    }),
    [displacements, draggingId, groupId, overId, reducedMotion, settledId],
  );

  return {
    draggingId,
    overId,
    activeDrag,
    settledId,
    getHandleProps,
    getItemProps,
  };
}
