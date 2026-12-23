/** @file 验证 FanMenu 极坐标命中算法、跨节点微移兜底与缝隙透明圆层点击可靠性。 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  FanMenu,
  computeFanLayout,
  hitTestFanBlade,
  type FanLayoutResult,
  type FanMenuItem,
  type FanMenuSpread,
} from "../src/index.ts";

afterEach(cleanup);

const DEG_TO_RAD = Math.PI / 180;
const ORIGIN = 100;

/** 生成测试用布局、舞台矩形与环带中径。 */
function createLayout(count: number, spread: FanMenuSpread = "ring") {
  const layout = computeFanLayout({
    anchorPoint: { x: 300, y: 300 },
    viewportWidth: 1280,
    viewportHeight: 800,
    count,
    spread,
  });
  const rect = {
    left: ORIGIN,
    top: ORIGIN,
    width: layout.diameterPx,
    height: layout.diameterPx,
  };
  const midR = (layout.innerRadiusPx + layout.outerRadiusPx) / 2;
  return { layout, rect, midR };
}

/** 按相对舞台圆心的极坐标计算视口坐标。 */
function polarAt(layout: FanLayoutResult, deg: number, r: number) {
  const c = ORIGIN + layout.diameterPx / 2;
  return {
    clientX: c + r * Math.cos(deg * DEG_TO_RAD),
    clientY: c + r * Math.sin(deg * DEG_TO_RAD),
  };
}

/** 渲染星环 FanMenu 并为 `.z-fan-stage` 注入固定边界矩形。 */
function mountRing(items: readonly FanMenuItem[], inline: boolean) {
  const onClose = vi.fn();
  const { layout, midR } = createLayout(items.length, "ring");
  render(
    <FanMenu
      open
      inline={inline}
      spread="ring"
      anchorPoint={{ x: 300, y: 300 }}
      onClose={onClose}
      items={items}
    />,
  );
  const menu = screen.getByRole("menu");
  const stage = menu.querySelector(".z-fan-stage")!;
  const end = ORIGIN + layout.diameterPx;
  vi.spyOn(stage, "getBoundingClientRect").mockReturnValue({
    x: ORIGIN,
    y: ORIGIN,
    left: ORIGIN,
    top: ORIGIN,
    width: layout.diameterPx,
    height: layout.diameterPx,
    right: end,
    bottom: end,
    toJSON: () => ({}),
  });
  return { menu, stage, layout, midR, onClose };
}

describe("@zaiji/ui FanMenu 零盲区极坐标命中与抗微移点击", () => {
  it("hitTestFanBlade 精确区分扇叶中央、间隙吸附、跨 ±180° 接缝、圆心与圆外", () => {
    const { layout: ring, rect, midR } = createLayout(4, "ring");
    const hit = (deg: number, r = midR) => {
      const pt = polarAt(ring, deg, r);
      return hitTestFanBlade(ring, rect, pt.clientX, pt.clientY);
    };

    ring.blades.forEach((b, idx) => expect(hit(b.midDeg)).toBe(idx));
    expect(hit(-174)).toBe(3);
    expect(hit(-45.4)).toBe(0);
    expect(hit(-44.6)).toBe(1);
    expect(hit(-135.4)).toBe(3);
    expect(hit(0, ring.innerRadiusPx - 3)).toBe(-1);
    expect(hit(0, ring.outerRadiusPx + 9)).toBe(-1);

    const { layout: fan, rect: fanRect } = createLayout(4, "fan");
    const blank = polarAt(fan, 90, midR);
    expect(hitTestFanBlade(fan, fanRect, blank.clientX, blank.clientY)).toBe(
      -1,
    );
    expect(hitTestFanBlade({ ...fan, blades: [] }, fanRect, 200, 200)).toBe(-1);
  });

  it("path 按下微移到 button 松开冒泡到 stage 仍准确触发 1 次 onSelect", () => {
    const [onA, onB, onDisabled] = [vi.fn(), vi.fn(), vi.fn()];
    const { menu, stage, layout, midR } = mountRing(
      [
        { id: "a", label: "工作台", onSelect: onA },
        { id: "b", label: "式神录", onSelect: onB },
        { id: "c", label: "禁用项", disabled: true, onSelect: onDisabled },
        { id: "d", label: "设置", onSelect: vi.fn() },
      ],
      true,
    );
    const sectors = menu.querySelectorAll("path.z-fan-sector");
    const nodes = menu.querySelectorAll("button.z-fan-node");

    const pt1 = polarAt(layout, layout.blades[1]!.midDeg, midR);
    fireEvent.mouseDown(sectors[1]!, pt1);
    fireEvent.mouseUp(nodes[1]!, pt1);
    fireEvent.click(stage, pt1);
    expect(onB).toHaveBeenCalledTimes(1);

    const pt0 = polarAt(layout, layout.blades[0]!.midDeg, midR);
    fireEvent.mouseDown(nodes[0]!, pt0);
    fireEvent.mouseUp(sectors[0]!, pt0);
    fireEvent.click(stage, pt0);
    expect(onA).toHaveBeenCalledTimes(1);

    const pt2 = polarAt(layout, layout.blades[2]!.midDeg, midR);
    fireEvent.mouseDown(sectors[2]!, pt2);
    fireEvent.mouseUp(nodes[2]!, pt2);
    fireEvent.click(stage, pt2);
    expect(onDisabled).not.toHaveBeenCalled();

    fireEvent.mouseDown(menu.querySelector("button.z-fan-hub")!, pt1);
    fireEvent.click(stage, pt1);
    expect(onB).toHaveBeenCalledTimes(1);
  });

  it("点击 .z-fan-hit-area 缝隙命中对应扇叶、悬停不丢高亮且不误关闭菜单", () => {
    const [onLeaf, onDisabled] = [vi.fn(), vi.fn()];
    const { menu, stage, layout, midR, onClose } = mountRing(
      [
        { id: "leaf", label: "打开庭院", onSelect: onLeaf },
        {
          id: "skins",
          label: "切换形象",
          children: [{ id: "s1", label: "蝶步韶华", onSelect: vi.fn() }],
        },
        { id: "locked", label: "锁定项", disabled: true, onSelect: onDisabled },
        { id: "more", label: "更多", onSelect: vi.fn() },
      ],
      false,
    );
    const hitArea = menu.querySelector("circle.z-fan-hit-area")!;
    const gapToSkins = polarAt(layout, -44.6, midR);

    fireEvent.mouseMove(stage, gapToSkins);
    expect(
      menu
        .querySelectorAll("path.z-fan-sector")[1]
        ?.getAttribute("data-active"),
    ).toBe("true");

    fireEvent.mouseDown(hitArea, gapToSkins);
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(hitArea, gapToSkins);
    expect(screen.getByRole("menuitem", { name: "蝶步韶华" })).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /返回上级菜单/ }));
    const gapToLocked = polarAt(layout, 45.4, midR);
    fireEvent.mouseDown(hitArea, gapToLocked);
    fireEvent.click(hitArea, gapToLocked);
    expect(onDisabled).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(menu.querySelectorAll("path.z-fan-sector")[0]!);
    expect(onLeaf).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("普通点击 button 与 path 各仅触发 1 次且禁用项与圆枢互不误触", () => {
    const [onA, onB] = [vi.fn(), vi.fn()];
    const { menu, onClose } = mountRing(
      [
        { id: "a", label: "主界面", onSelect: onA },
        { id: "b", label: "养成", onSelect: onB },
        { id: "c", label: "禁用", disabled: true, onSelect: onA },
      ],
      true,
    );
    fireEvent.click(menu.querySelectorAll("path.z-fan-sector")[0]!);
    fireEvent.click(menu.querySelectorAll("button.z-fan-node")[1]!);
    fireEvent.click(menu.querySelectorAll("path.z-fan-sector")[2]!);
    fireEvent.click(menu.querySelectorAll("button.z-fan-node")[2]!);
    fireEvent.click(menu.querySelector("button.z-fan-hub")!);

    expect(onA).toHaveBeenCalledTimes(1);
    expect(onB).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
