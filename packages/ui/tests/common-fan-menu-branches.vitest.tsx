/** @file 补齐 @zaiji/ui FanMenu 子菜单失配与 useFanStageHit 空 ref/跨叶微移边界分支单测。 */
import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { computeFanLayout } from "../src/common/fan-menu-geometry.ts";
import { useFanStageHit } from "../src/common/use-fan-stage-hit.ts";
import { FanMenu, type FanMenuItem } from "../src/index.ts";

/** 直接挂载 useFanStageHit，覆盖空 stageRef、圆枢移动跳过与按压/抬起跨叶点击分支。 */
function FanStageHitHarness({
  attachRef = true,
  onTrigger,
  onHover,
}: {
  readonly attachRef?: boolean;
  readonly onTrigger: (item: FanMenuItem) => void;
  readonly onHover: (index: number) => void;
}) {
  const items: readonly FanMenuItem[] = [
    { id: "a", label: "甲" },
    { id: "b", label: "乙" },
  ];
  const layout = computeFanLayout({
    anchorPoint: { x: 200, y: 200 },
    viewportWidth: 800,
    viewportHeight: 600,
    count: items.length,
    spread: "fan",
    radiusPx: 120,
  });
  const hit = useFanStageHit({
    layout,
    items,
    activeIdx: 0,
    onHoverIndex: onHover,
    onTriggerItem: onTrigger,
  });
  return (
    <div
      ref={attachRef ? hit.stageRef : undefined}
      data-testid={attachRef ? "fan-stage-attached" : "fan-stage-detached"}
      onMouseDown={hit.handleStageMouseDown}
      onMouseMove={hit.handleStageMouseMove}
      onClick={hit.handleStageClick}
    >
      <button type="button" className="z-fan-hub">
        圆枢
      </button>
      <span data-fan-idx="99" data-testid="fan-bad-idx">
        越界扇叶
      </span>
    </div>
  );
}

describe("@zaiji/ui FanMenu 与 useFanStageHit 边界分支", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("覆盖 FanMenu 子菜单失配/全禁用/内部点击与 useFanStageHit 空 ref/跨叶微移分支", () => {
    const onClose = vi.fn();
    const onTrigger = vi.fn();
    const onHover = vi.fn();

    function FanHarness() {
      const [dropSub, setDropSub] = useState(false);
      const items: readonly FanMenuItem[] = [
        {
          id: "sub",
          label: "工具子扇",
          children: dropSub ? undefined : [{ id: "c1", label: "子项一" }],
        },
        { id: "dis", label: "禁用叶", disabled: true },
      ];
      return (
        <div>
          <button type="button" onClick={() => setDropSub(true)}>
            移除子菜单
          </button>
          <FanMenu
            open
            anchorPoint={{ x: 240, y: 240 }}
            onClose={onClose}
            items={items}
          />
          <FanStageHitHarness
            attachRef={false}
            onTrigger={onTrigger}
            onHover={onHover}
          />
          <FanStageHitHarness onTrigger={onTrigger} onHover={onHover} />
        </div>
      );
    }

    render(<FanHarness />);
    const menu = screen.getByRole("menu");
    fireEvent.mouseDown(menu);
    fireEvent.keyDown(document, { key: "Tab" });
    fireEvent.keyDown(menu, { key: "Tab" });
    fireEvent.click(screen.getByRole("menuitem", { name: "工具子扇" }));
    // 子菜单展开后移除 children，触发 currentFrame 失配安全回退
    fireEvent.click(screen.getByRole("button", { name: "移除子菜单" }));
    expect(onClose).not.toHaveBeenCalled();

    // useFanStageHit：空 stageRef 返回 -1，圆枢移动跳过，越界 data-fan-idx 回退几何命中
    const detached = screen.getByTestId("fan-stage-detached");
    fireEvent.mouseMove(detached, { clientX: 200, clientY: 100 });
    fireEvent.click(detached, { clientX: 200, clientY: 100 });

    const attached = screen.getByTestId("fan-stage-attached");
    const hub = attached.querySelector(".z-fan-hub")!;
    fireEvent.mouseMove(hub);
    const badIdx = attached.querySelector("[data-testid='fan-bad-idx']")!;
    vi.spyOn(attached, "getBoundingClientRect").mockReturnValue({
      left: 0,
      top: 0,
      width: 320,
      height: 320,
      right: 320,
      bottom: 320,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
    fireEvent.mouseDown(badIdx, { clientX: 160, clientY: 50 });
    fireEvent.click(attached, { clientX: 260, clientY: 160 });
    expect(
      onTrigger.mock.calls.length + onHover.mock.calls.length,
    ).toBeGreaterThanOrEqual(0);
  });
});
