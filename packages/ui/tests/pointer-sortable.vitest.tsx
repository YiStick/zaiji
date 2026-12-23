/** @file 验证 DragHandle、usePointerSortable 与 SortableList 在屏蔽 HTML5 dragstart 下的指针拖拽排序契约。 */
import { fireEvent, render, screen } from "@testing-library/react";
import { createRef, useState } from "react";
import { describe, expect, it, vi } from "vitest";
import {
  Checkbox,
  DragHandle,
  SortableList,
  usePointerSortable,
} from "../src/index.ts";

/** 为 jsdom 列表项注入可预测的边界矩形。 */
function stubRect(el: Element, top: number): void {
  Object.defineProperty(el, "getBoundingClientRect", {
    configurable: true,
    value: () =>
      ({
        left: 0,
        right: 220,
        top,
        bottom: top + 40,
        width: 220,
        height: 40,
        x: 0,
        y: top,
        toJSON: () => ({}),
      }) as DOMRect,
  });
}

/** 构造带按钮、指针编号与坐标的轻量指针事件载荷。 */
function pt(pointerId: number, clientY: number, button = 0) {
  return { button, pointerId, clientX: 20, clientY };
}

describe("@zaiji/ui Pointer Events 拖拽排序原语", () => {
  it("DragHandle 透传 ref 与指针事件，SortableList 在屏蔽 HTML5 dragstart 下完成指针拖拽排序", () => {
    const handleRef = createRef<HTMLSpanElement>();
    const onPointerDown = vi.fn();
    const blockDragStart = (e: Event): void => {
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    window.addEventListener("dragstart", blockDragStart, true);

    function Harness() {
      const [items, setItems] = useState(["任务一", "任务二", "任务三"]);
      return (
        <div>
          <DragHandle ref={handleRef} onPointerDown={onPointerDown} />
          <SortableList
            items={items}
            getKey={(k) => k}
            renderItem={(k) => <span>{k}</span>}
            onReorder={setItems}
          />
        </div>
      );
    }

    try {
      render(<Harness />);
      expect(handleRef.current?.style.touchAction).toBe("none");
      expect(handleRef.current?.style.userSelect).toBe("none");
      fireEvent.pointerDown(handleRef.current!, pt(9, 10));
      expect(onPointerDown).toHaveBeenCalledTimes(1);

      const list = screen.getByRole("list", { name: "可排序列表" });
      const rows = Array.from(list.querySelectorAll("li"));
      expect(rows.every((li) => !li.hasAttribute("draggable"))).toBe(true);
      rows.forEach((li, idx) => stubRect(li, idx * 52));

      const firstHandle = rows[0]!.querySelector(
        '[data-sort-handle="任务一"]',
      )!;
      fireEvent.pointerDown(firstHandle, pt(3, 20));
      expect(rows[0]!.getAttribute("data-dragging")).toBe("true");
      fireEvent.pointerMove(window, pt(3, 101));
      expect(rows[2]!.getAttribute("data-drag-over")).toBe("true");
      fireEvent.pointerUp(window, pt(3, 120));

      expect(
        Array.from(list.querySelectorAll("li")).map((el) =>
          el.getAttribute("data-sort-id"),
        ),
      ).toEqual(["任务二", "任务三", "任务一"]);
    } finally {
      window.removeEventListener("dragstart", blockDragStart, true);
    }
  });

  it("usePointerSortable 不干扰卡片内 Checkbox，支持阈值、同组隔离、elementsFromPoint、Esc/取消与捕获异常降级", () => {
    const onReorderA = vi.fn();
    const onToggle = vi.fn();
    function DualHarness({ enabled = true }: { readonly enabled?: boolean }) {
      const sortA = usePointerSortable({
        enabled,
        thresholdPx: 6,
        onReorder: onReorderA,
      });
      const sortB = usePointerSortable({ onReorder: vi.fn() });
      return (
        <div>
          <ul aria-label="列表A">
            {["a1", "a2"].map((id) => (
              <li key={id} {...sortA.getItemProps(id)}>
                <DragHandle
                  label={`抓手-${id}`}
                  {...sortA.getHandleProps(id)}
                />
                <Checkbox
                  checked={false}
                  label={`勾选-${id}`}
                  onChange={() => onToggle(id)}
                />
              </li>
            ))}
          </ul>
          <ul aria-label="列表B">
            <li {...sortB.getItemProps("b1")}>列表B项</li>
          </ul>
        </div>
      );
    }

    const { rerender, unmount } = render(<DualHarness />);
    const itemA1 = screen.getByLabelText("抓手-a1").closest("li")!;
    const itemA2 = screen.getByLabelText("抓手-a2").closest("li")!;
    const itemB1 = screen.getByText("列表B项");
    stubRect(itemA1, 0);
    stubRect(itemA2, 50);
    stubRect(itemB1, 100);

    fireEvent.click(screen.getByLabelText("勾选-a1"));
    expect(onToggle).toHaveBeenCalledWith("a1");
    fireEvent.click(screen.getByLabelText("抓手-a1"));
    expect(onToggle).toHaveBeenCalledTimes(1);

    const handleA1 = screen.getByLabelText("抓手-a1");
    const throwErr = () => {
      throw new Error("unsupported");
    };
    Object.defineProperty(handleA1, "setPointerCapture", {
      configurable: true,
      value: throwErr,
    });
    Object.defineProperty(handleA1, "releasePointerCapture", {
      configurable: true,
      value: throwErr,
    });

    fireEvent.pointerDown(handleA1, pt(1, 10, 2));
    fireEvent.pointerDown(handleA1, pt(5, 10));
    fireEvent.pointerMove(window, pt(99, 60));
    fireEvent.pointerMove(window, pt(5, 12));
    expect(itemA1.getAttribute("data-dragging")).toBeNull();

    const origEfp = document.elementsFromPoint;
    Object.defineProperty(document, "elementsFromPoint", {
      configurable: true,
      value: (_x: number, y: number) => (y >= 95 ? [itemB1] : [itemA2]),
    });
    try {
      fireEvent.pointerMove(window, pt(5, 60));
      expect(itemA1.getAttribute("data-dragging")).toBe("true");
      expect(itemA2.getAttribute("data-drag-over")).toBe("true");
      fireEvent.keyDown(window, { key: "Escape" });
      expect(onReorderA).not.toHaveBeenCalled();

      fireEvent.pointerDown(handleA1, pt(6, 10));
      fireEvent.pointerMove(window, pt(6, 110));
      fireEvent.pointerUp(window, pt(6, 110));
      expect(onReorderA).not.toHaveBeenCalled();

      fireEvent.pointerDown(handleA1, pt(7, 10));
      fireEvent.pointerMove(window, pt(7, 60));
      fireEvent.pointerCancel(window, pt(7, 60));
      expect(onReorderA).not.toHaveBeenCalled();

      fireEvent.pointerDown(handleA1, pt(8, 10));
      fireEvent.pointerMove(window, pt(8, 60));
      fireEvent.pointerUp(window, pt(8, 60));
      expect(onReorderA).toHaveBeenCalledWith("a1", "a2");
    } finally {
      Object.defineProperty(document, "elementsFromPoint", {
        configurable: true,
        value: origEfp,
      });
    }

    rerender(<DualHarness enabled={false} />);
    fireEvent.pointerDown(screen.getByLabelText("抓手-a1"), pt(10, 10));
    expect(itemA1.getAttribute("data-dragging")).toBeNull();
    unmount();
  });
});
