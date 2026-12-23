/** @file 验证指针拖拽排序多列 Grid FLIP 兄弟滑移、SortableOverlay 180ms 归位与减弱动效降级。 */
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DragHandle,
  SortableOverlay,
  computeSortableDisplacements,
  usePointerSortable,
  type SortableRect,
} from "../src/index.ts";

/** 构造固定尺寸测试矩形。 */
const box = (left: number, top: number, w = 100, h = 50): SortableRect => ({
  left,
  top,
  right: left + w,
  bottom: top + h,
  width: w,
  height: h,
});

const GRID_RECTS: ReadonlyMap<string, SortableRect> = new Map([
  ["a", box(0, 0)],
  ["b", box(120, 0)],
  ["c", box(0, 70)],
  ["d", box(120, 70)],
]);

/** 构造指针事件载荷。 */
const pt = (pointerId: number, clientX: number, clientY: number) => ({
  button: 0,
  pointerId,
  clientX,
  clientY,
});

/** 2 列网格拖拽测试夹具。 */
function GridHarness({
  onReorder,
}: {
  readonly onReorder: (src: string, tgt: string) => void;
}) {
  const [ids, setIds] = useState(["a", "b", "c", "d"]);
  const sort = usePointerSortable({
    items: ids,
    onReorder: (src, tgt) => {
      onReorder(src, tgt);
      setIds((prev) => {
        const next = [...prev];
        const [picked] = next.splice(prev.indexOf(src), 1);
        if (picked) next.splice(prev.indexOf(tgt), 0, picked);
        return next;
      });
    },
  });
  return (
    <div>
      {ids.map((id) => (
        <div key={id} data-testid={`card-${id}`} {...sort.getItemProps(id)}>
          <DragHandle label={`拖-${id}`} {...sort.getHandleProps(id)} />
          <span>{id}</span>
        </div>
      ))}
      <SortableOverlay activeDrag={sort.activeDrag}>
        {(id) => <div data-testid="overlay-mirror">镜像-{id}</div>}
      </SortableOverlay>
    </div>
  );
}

/** 批量为夹具卡片挂载 2 列网格坐标矩形。 */
function bindGridRects(): void {
  for (const [id, r] of GRID_RECTS) {
    Object.defineProperty(
      screen.getByTestId(`card-${id}`),
      "getBoundingClientRect",
      {
        configurable: true,
        value: () =>
          ({ ...r, x: r.left, y: r.top, toJSON: () => ({}) }) as DOMRect,
      },
    );
  }
}

describe("@zaiji/ui 指针 FLIP 兄弟滑移与 SortableOverlay 归位", () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("支持 2 列 Grid 跨行折行让位、浮空跟随、松手同步重排与 180ms Drop Settle 归位", () => {
    vi.useFakeTimers();
    const order = ["a", "b", "c", "d"];
    const fwd = computeSortableDisplacements(order, GRID_RECTS, "a", "c");
    expect(fwd.get("b")).toEqual({ dx: -120, dy: 0 });
    expect(fwd.get("c")).toEqual({ dx: 120, dy: -70 });
    expect(fwd.get("a")).toEqual({ dx: 0, dy: 70 });

    const bwd = computeSortableDisplacements(order, GRID_RECTS, "d", "b");
    expect(bwd.get("b")).toEqual({ dx: -120, dy: 70 });
    expect(bwd.get("c")).toEqual({ dx: 120, dy: 0 });

    const onReorder = vi.fn();
    render(<GridHarness onReorder={onReorder} />);
    bindGridRects();

    fireEvent.pointerDown(screen.getByLabelText("拖-a"), pt(1, 20, 20));
    fireEvent.pointerMove(window, pt(1, 30, 90));
    const cardC = screen.getByTestId("card-c");
    expect(cardC.style.transform).toBe("translate3d(120px, -70px, 0)");
    expect(cardC.style.transition).toContain("transform 200ms");

    const overlay = screen.getByTestId("overlay-mirror").parentElement!;
    expect(overlay.getAttribute("aria-hidden")).toBe("true");
    expect(overlay.getAttribute("data-drag-phase")).toBe("dragging");
    expect(overlay.style.pointerEvents).toBe("none");
    expect(overlay.style.transform).toContain("scale(1.02)");

    fireEvent.pointerUp(window, pt(1, 30, 90));
    expect(onReorder).toHaveBeenCalledWith("a", "c");
    const cardA = screen.getByTestId("card-a");
    expect(cardA.getAttribute("data-drag-settled")).toBe("true");
    expect(cardC.style.transform).toBe("");
    expect(overlay.getAttribute("data-drag-phase")).toBe("settling");
    expect(overlay.style.transform).toBe("translate3d(0px, 70px, 0) scale(1)");

    act(() => vi.advanceTimersByTime(190));
    expect(screen.queryByTestId("overlay-mirror")).toBeNull();
    act(() => vi.advanceTimersByTime(250));
    expect(cardA.getAttribute("data-drag-settled")).toBeNull();

    fireEvent.pointerDown(screen.getByLabelText("拖-b"), pt(9, 150, 20));
    fireEvent.pointerUp(window, pt(9, 150, 20));
    const mirror = screen.getByTestId("overlay-mirror").parentElement;
    expect(mirror?.getAttribute("data-drag-phase")).toBe("settling");
    act(() => vi.advanceTimersByTime(190));
  });

  it("prefers-reduced-motion: reduce 关闭过渡并即刻卸载，SortableOverlay 支持静态子元素与自定义类名", () => {
    const origMatchMedia = window.matchMedia;
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      writable: true,
      value: (q: string) =>
        ({
          matches: q === "(prefers-reduced-motion: reduce)",
        }) as MediaQueryList,
    });
    try {
      const onReorder = vi.fn();
      render(<GridHarness onReorder={onReorder} />);
      bindGridRects();
      fireEvent.pointerDown(screen.getByLabelText("拖-a"), pt(2, 20, 20));
      fireEvent.pointerMove(window, pt(2, 30, 90));
      expect(screen.getByTestId("card-c").style.transition).toBe("");
      fireEvent.pointerUp(window, pt(2, 30, 90));
      expect(onReorder).toHaveBeenCalledWith("a", "c");
      expect(screen.queryByTestId("overlay-mirror")).toBeNull();
    } finally {
      Object.defineProperty(window, "matchMedia", {
        configurable: true,
        writable: true,
        value: origMatchMedia,
      });
    }
    const drag = {
      id: "x",
      initialRect: box(0, 0, 0, 0),
      deltaX: 5,
      deltaY: 5,
      phase: "dragging" as const,
      settleTargetRect: null,
    };
    render(
      <SortableOverlay className="custom-ov" activeDrag={drag}>
        <span data-testid="static-ov">静态镜像</span>
      </SortableOverlay>,
    );
    expect(screen.getByTestId("static-ov").parentElement?.className).toContain(
      "custom-ov",
    );
  });
});
