/** @file 指针拖拽排序槽位快照、单/多列 Grid FLIP 位移计算、跨组隔离命中与让位样式构建。 */
import type { CSSProperties } from "react";
import type {
  SortableDisplacement,
  SortableRect,
} from "./pointer-sortable-types.ts";

/** 卡片间隙吸附的最大像素距离平方（64px），避免跨缝拖动时落点闪烁。 */
const MAX_SNAP_DISTANCE_SQ = 64 * 64;

/** 将 DOMRect 提取为纯只读数值快照。 */
export function toSortableRect(rect: DOMRect): SortableRect {
  return {
    left: rect.left,
    top: rect.top,
    right: rect.right,
    bottom: rect.bottom,
    width: rect.width,
    height: rect.height,
  };
}

/** 判断矩形是否具有非零有效面积。 */
export function hasSortableRectSize(rect: SortableRect): boolean {
  return rect.width > 0 || rect.height > 0;
}

/** 检测当前环境是否启用了减弱动效无障碍偏好。 */
export function prefersReducedSortableMotion(): boolean {
  if (
    typeof window === "undefined" ||
    typeof window.matchMedia !== "function"
  ) {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** 计算点到轴对齐矩形边界的平方距离（点在矩形内时为 0）。 */
function pointToRectDistSq(x: number, y: number, r: SortableRect): number {
  const dx = x < r.left ? r.left - x : x > r.right ? x - r.right : 0;
  const dy = y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0;
  return dx * dx + dy * dy;
}

/** 采集同排序组内所有 [data-sort-id] 节点的初始视口矩形快照。 */
export function captureGroupSlotRects(
  groupId: string,
): ReadonlyMap<string, SortableRect> {
  const map = new Map<string, SortableRect>();
  if (typeof document === "undefined") return map;
  const nodes = document.querySelectorAll<HTMLElement>("[data-sort-id]");
  for (const node of nodes) {
    if (node.getAttribute("data-sort-group") !== groupId) continue;
    const id = node.getAttribute("data-sort-id");
    if (id) map.set(id, toSortableRect(node.getBoundingClientRect()));
  }
  return map;
}

/** 从矩形映射中检索命中或间隙吸附的最近条目 id。 */
function hitTestSlotMap(
  slotRects: ReadonlyMap<string, SortableRect>,
  clientX: number,
  clientY: number,
): string | null {
  let nearestId: string | null = null;
  let nearestDistSq = Number.POSITIVE_INFINITY;
  for (const [id, rect] of slotRects) {
    if (!hasSortableRectSize(rect)) continue;
    const distSq = pointToRectDistSq(clientX, clientY, rect);
    if (distSq === 0) return id;
    if (distSq < nearestDistSq) {
      nearestDistSq = distSq;
      nearestId = id;
    }
  }
  return nearestDistSq <= MAX_SNAP_DISTANCE_SQ ? nearestId : null;
}

/**
 * 依据指针坐标解析同排序组内命中的目标项标识：
 * 优先以 elementsFromPoint 阻断跨组误命中，再基于初始槽位快照稳定命中。
 */
export function resolveSortTargetId(
  groupId: string,
  clientX: number,
  clientY: number,
  slotRects?: ReadonlyMap<string, SortableRect>,
): string | null {
  let efpSameGroupId: string | null = null;
  if (typeof document.elementsFromPoint === "function") {
    for (const el of document.elementsFromPoint(clientX, clientY)) {
      const item = el.closest("[data-sort-id]");
      if (!item) continue;
      if (item.getAttribute("data-sort-group") !== groupId) return null;
      efpSameGroupId = item.getAttribute("data-sort-id");
      break;
    }
  }
  if (slotRects && slotRects.size > 0) {
    for (const rect of slotRects.values()) {
      if (hasSortableRectSize(rect)) {
        return hitTestSlotMap(slotRects, clientX, clientY) ?? efpSameGroupId;
      }
    }
  }
  if (efpSameGroupId) return efpSameGroupId;
  return hitTestSlotMap(captureGroupSlotRects(groupId), clientX, clientY);
}

/**
 * 基于初始槽位快照计算源项占位槽与兄弟项的 2D 让位偏移量（兼容单列与多列 CSS Grid）。
 */
export function computeSortableDisplacements(
  order: readonly string[],
  slotRects: ReadonlyMap<string, SortableRect>,
  sourceId: string | null,
  targetId: string | null,
): ReadonlyMap<string, SortableDisplacement> {
  const result = new Map<string, SortableDisplacement>();
  if (!sourceId || !targetId || sourceId === targetId) return result;
  const fromIdx = order.indexOf(sourceId);
  const toIdx = order.indexOf(targetId);
  if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx) return result;

  for (let oldIdx = 0; oldIdx < order.length; oldIdx += 1) {
    let newIdx = oldIdx;
    if (oldIdx === fromIdx) newIdx = toIdx;
    else if (fromIdx < toIdx && oldIdx > fromIdx && oldIdx <= toIdx)
      newIdx = oldIdx - 1;
    else if (fromIdx > toIdx && oldIdx >= toIdx && oldIdx < fromIdx)
      newIdx = oldIdx + 1;
    if (newIdx === oldIdx) continue;
    const itemId = order[oldIdx];
    const targetSlotId = order[newIdx];
    if (!itemId || !targetSlotId) continue;
    const fromRect = slotRects.get(itemId);
    const toRect = slotRects.get(targetSlotId);
    if (
      !fromRect ||
      !toRect ||
      !hasSortableRectSize(fromRect) ||
      !hasSortableRectSize(toRect)
    ) {
      continue;
    }
    result.set(itemId, {
      dx: Math.round((toRect.left - fromRect.left) * 100) / 100,
      dy: Math.round((toRect.top - fromRect.top) * 100) / 100,
    });
  }
  return result;
}

/** 为拖拽中的列表/网格条目生成纯合成层 translate3d 让位样式。 */
export function buildSortableItemStyle(
  id: string,
  draggingId: string | null,
  displacements: ReadonlyMap<string, SortableDisplacement>,
  reducedMotion: boolean,
): CSSProperties | undefined {
  if (draggingId === null) return undefined;
  const delta = displacements.get(id);
  const dx = delta?.dx ?? 0;
  const dy = delta?.dy ?? 0;
  if (reducedMotion) {
    return dx !== 0 || dy !== 0
      ? { transform: `translate3d(${dx}px, ${dy}px, 0)` }
      : undefined;
  }
  return {
    transform: `translate3d(${dx}px, ${dy}px, 0)`,
    transition: "transform 200ms var(--z-ease-enter)",
  };
}
