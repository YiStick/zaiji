/** @file 补齐 @zaiji/ui 指针拖拽排序几何计算与会话控制器的边界分支单测。 */
import type { PointerEvent as ReactPointerEvent } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  captureGroupSlotRects,
  computeSortableDisplacements,
  hasSortableRectSize,
  resolveSortTargetId,
} from "../src/common/pointer-sortable-geometry.ts";
import { startSortablePointerSession } from "../src/common/pointer-sortable-session.ts";
import type { SortableRect } from "../src/common/pointer-sortable-types.ts";

/** 构造测试用不可变槽位矩形快照。 */
function rect(
  left: number,
  top: number,
  width: number,
  height: number,
): SortableRect {
  return {
    left,
    top,
    right: left + width,
    bottom: top + height,
    width,
    height,
  };
}

describe("@zaiji/ui 指针拖拽排序几何与会话边界分支", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("覆盖 pointer-sortable-geometry 距离吸附、跨组过滤、零尺寸与位移容错分支", () => {
    expect(hasSortableRectSize(rect(0, 0, 0, 20))).toBe(true);
    expect(hasSortableRectSize(rect(0, 0, 0, 0))).toBe(false);

    const slotMap = new Map<string, SortableRect>([
      ["zero", rect(0, 0, 0, 0)],
      ["a", rect(100, 100, 80, 40)],
      ["b", rect(220, 100, 80, 40)],
    ]);

    // 左侧越界但在 64px 吸附范围内命中 a；过远返回 null
    expect(resolveSortTargetId("g1", 80, 120, slotMap)).toBe("a");
    expect(resolveSortTargetId("g1", 10, 10, slotMap)).toBeNull();

    // 存在非排序干扰节点与同组节点时的 elementsFromPoint 兜底分支
    const noiseEl = document.createElement("div");
    const itemEl = document.createElement("div");
    itemEl.setAttribute("data-sort-group", "g1");
    itemEl.setAttribute("data-sort-id", "b");
    document.body.append(noiseEl, itemEl);
    const origEfp = document.elementsFromPoint;
    document.elementsFromPoint = vi.fn(() => [noiseEl, itemEl]);
    try {
      expect(resolveSortTargetId("g1", 10, 10, slotMap)).toBe("b");
      expect(
        resolveSortTargetId(
          "g1",
          10,
          10,
          new Map([["zero", rect(0, 0, 0, 0)]]),
        ),
      ).toBe("b");
      document.elementsFromPoint = vi.fn(() => [noiseEl]);
      expect(resolveSortTargetId("g1", 10, 10)).toBeNull();
      expect(captureGroupSlotRects("g1").has("b")).toBe(true);
    } finally {
      document.elementsFromPoint = origEfp;
      noiseEl.remove();
      itemEl.remove();
    }

    // 位移计算遇到缺失或零尺寸槽位时安全跳过
    expect(
      computeSortableDisplacements(["a", "b"], slotMap, "missing", "b").size,
    ).toBe(0);
    expect(
      computeSortableDisplacements(["zero", "a"], slotMap, "zero", "a").size,
    ).toBe(0);
  });

  it("覆盖 pointer-sortable-session 缺失源矩形、错 pointerId 与非 Esc 键过滤分支", () => {
    const onDragging = vi.fn();
    const onActive = vi.fn();
    const btn = document.createElement("button");
    const fakeEvent = {
      currentTarget: btn,
      pointerId: 7,
      clientX: 10,
      clientY: 10,
    } as unknown as ReactPointerEvent<HTMLElement>;

    const cleanup = startSortablePointerSession({
      groupId: "empty-group",
      sourceId: "ghost",
      thresholdPx: 0,
      event: fakeEvent,
      getItems: () => undefined,
      onReorder: vi.fn(),
      onSnapshot: vi.fn(),
      onDraggingChange: onDragging,
      onOverChange: vi.fn(),
      onActiveDragChange: onActive,
      onSettledChange: vi.fn(),
      scheduleSettle: vi.fn(),
      scheduleSettledClear: vi.fn(),
    });

    // 错 pointerId 与非 Escape 键应直接忽略，最后由同 pointerId 取消会话
    window.dispatchEvent(
      new PointerEvent("pointermove", {
        pointerId: 99,
        clientX: 50,
        clientY: 50,
      }),
    );
    window.dispatchEvent(
      new PointerEvent("pointerup", {
        pointerId: 99,
        clientX: 50,
        clientY: 50,
      }),
    );
    window.dispatchEvent(new PointerEvent("pointercancel", { pointerId: 99 }));
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    expect(onDragging).toHaveBeenCalledTimes(1);
    window.dispatchEvent(new PointerEvent("pointercancel", { pointerId: 7 }));
    cleanup();
    expect(onDragging).toHaveBeenLastCalledWith(null);
  });
});
