/** @file 指针拖拽会话控制器（管理 window 监听、阈值激活、同步重排与 180ms 归位定时器）。 */
import type { PointerEvent as ReactPointerEvent } from "react";
import { registerOverlayLayer } from "./overlay-stack.ts";
import {
  captureGroupSlotRects,
  hasSortableRectSize,
  prefersReducedSortableMotion,
  resolveSortTargetId,
} from "./pointer-sortable-geometry.ts";
import {
  EMPTY_SORTABLE_RECT,
  type PointerSortableActiveDrag,
  type SortableRect,
} from "./pointer-sortable-types.ts";

/** 松手后浮空层归位动画持续时间（ms）。 */
const DROP_SETTLE_MS = 180;
/** 落地项微亮确认状态持续时间（ms）。 */
const SETTLED_HIGHLIGHT_MS = 420;

/** 指针拖拽会话上下文与状态回调集合。 */
export interface SortablePointerSessionParams {
  readonly groupId: string;
  readonly sourceId: string;
  readonly thresholdPx: number;
  readonly event: ReactPointerEvent<HTMLElement>;
  readonly getItems: () => readonly string[] | undefined;
  readonly onReorder: (sourceId: string, targetId: string) => void;
  readonly onSnapshot: (
    slotRects: ReadonlyMap<string, SortableRect>,
    order: readonly string[],
  ) => void;
  readonly onDraggingChange: (id: string | null) => void;
  readonly onOverChange: (id: string | null) => void;
  readonly onActiveDragChange: (drag: PointerSortableActiveDrag | null) => void;
  readonly onSettledChange: (id: string | null) => void;
  readonly scheduleSettle: (fn: () => void, ms: number) => void;
  readonly scheduleSettledClear: (fn: () => void, ms: number) => void;
}

/** 尝试安全调用指针捕获或释放（合成事件不支持时静默降级）。 */
function safePointerCapture(
  el: HTMLElement,
  pointerId: number,
  action: "set" | "release",
): void {
  try {
    if (action === "set") el.setPointerCapture?.(pointerId);
    else el.releasePointerCapture?.(pointerId);
  } catch {
    /* 合成事件不支持指针捕获或节点已卸载时安全忽略。 */
  }
}

/**
 * 启动一次原生 Pointer Events 拖拽排序会话并返回注销清理函数。
 * @param params 会话分组、源项 id、阈值及状态同步回调。
 * @returns 清理所有全局事件监听与指针捕获的函数。
 */
export function startSortablePointerSession(
  params: SortablePointerSessionParams,
): () => void {
  const {
    groupId,
    sourceId,
    thresholdPx,
    event,
    getItems,
    onReorder,
    onSnapshot,
    onDraggingChange,
    onOverChange,
    onActiveDragChange,
    onSettledChange,
    scheduleSettle,
    scheduleSettledClear,
  } = params;

  const captureEl = event.currentTarget;
  const { pointerId, clientX: startX, clientY: startY } = event;
  let active = false;
  let overId: string | null = null;
  let slotRects: ReadonlyMap<string, SortableRect> = new Map();
  let initialRect = EMPTY_SORTABLE_RECT;

  const activate = (cx: number, cy: number): void => {
    active = true;
    slotRects = captureGroupSlotRects(groupId);
    const items = getItems();
    const order = items ? [...items] : Array.from(slotRects.keys());
    onSnapshot(slotRects, order);
    initialRect = slotRects.get(sourceId) ?? EMPTY_SORTABLE_RECT;
    onSettledChange(null);
    onDraggingChange(sourceId);
    onActiveDragChange({
      id: sourceId,
      initialRect,
      deltaX: cx - startX,
      deltaY: cy - startY,
      phase: "dragging",
      settleTargetRect: null,
    });
  };

  let cleaned = false;
  let unregisterEscape: (() => void) | null = null;
  const cleanup = (): void => {
    if (cleaned) return;
    cleaned = true;
    unregisterEscape?.();
    unregisterEscape = null;
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
    window.removeEventListener("pointercancel", onCancel);
    window.removeEventListener("blur", onBlur);
    safePointerCapture(captureEl, pointerId, "release");
  };

  const finish = (commit: boolean, x?: number, y?: number): void => {
    cleanup();
    const hit =
      commit && active && x !== undefined && y !== undefined
        ? resolveSortTargetId(groupId, x, y, slotRects)
        : null;
    const targetId = commit && active ? (hit ?? overId) : null;
    const didReorder = Boolean(targetId && targetId !== sourceId);
    if (didReorder && targetId) onReorder(sourceId, targetId);

    overId = null;
    onDraggingChange(null);
    onOverChange(null);
    if (!commit || !active) {
      onActiveDragChange(null);
      return;
    }
    if (didReorder) {
      onSettledChange(sourceId);
      scheduleSettledClear(() => onSettledChange(null), SETTLED_HIGHLIGHT_MS);
    }
    if (prefersReducedSortableMotion() || !hasSortableRectSize(initialRect)) {
      onActiveDragChange(null);
      return;
    }
    const settleRect =
      (didReorder && targetId ? slotRects.get(targetId) : null) ?? initialRect;
    onActiveDragChange({
      id: sourceId,
      initialRect,
      deltaX: (x ?? startX) - startX,
      deltaY: (y ?? startY) - startY,
      phase: "settling",
      settleTargetRect: settleRect,
    });
    scheduleSettle(() => onActiveDragChange(null), DROP_SETTLE_MS);
  };

  const onMove = (e: PointerEvent): void => {
    if (e.pointerId !== pointerId) return;
    if (!active) {
      if (Math.hypot(e.clientX - startX, e.clientY - startY) < thresholdPx)
        return;
      activate(e.clientX, e.clientY);
    }
    const hit = resolveSortTargetId(groupId, e.clientX, e.clientY, slotRects);
    const nextOver = hit && hit !== sourceId ? hit : null;
    if (overId !== nextOver) {
      overId = nextOver;
      onOverChange(nextOver);
    }
    onActiveDragChange({
      id: sourceId,
      initialRect,
      deltaX: e.clientX - startX,
      deltaY: e.clientY - startY,
      phase: "dragging",
      settleTargetRect: nextOver ? (slotRects.get(nextOver) ?? null) : null,
    });
  };
  const onUp = (e: PointerEvent): void => {
    if (e.pointerId === pointerId) finish(true, e.clientX, e.clientY);
  };
  const onCancel = (e: PointerEvent): void => {
    if (e.pointerId === pointerId) finish(false);
  };
  const onBlur = (): void => finish(false);

  safePointerCapture(captureEl, pointerId, "set");
  if (thresholdPx <= 0) activate(startX, startY);
  unregisterEscape = registerOverlayLayer({ onEscape: () => finish(false) });
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
  window.addEventListener("pointercancel", onCancel);
  window.addEventListener("blur", onBlur);

  return cleanup;
}
