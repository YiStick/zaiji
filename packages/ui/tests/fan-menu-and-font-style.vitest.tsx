/** @file 验证 @zaiji/ui 扇形菜单 FanMenu 几何避障、子扇面键盘交互与五档开源字风挂载。 */
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  FONT_FAMILY_TOKENS,
  FONT_STYLE_MODES,
  FanMenu,
  UiIcon,
  applyAppearanceToElement,
  computeFanLayout,
  describeAnnularSector,
  resolveAdaptiveFanArc,
} from "../src/index.ts";

describe("@zaiji/ui FanMenu 与五档开源字风模式全分支核验", () => {
  it("5 档开源字风令牌与 applyAppearanceToElement fontStyle 挂载正确", () => {
    expect(FONT_FAMILY_TOKENS.numeric).toContain("ZaijiInterNum");
    expect(FONT_FAMILY_TOKENS.game).toContain("ZaijiWenKai");
    expect(FONT_FAMILY_TOKENS.rarity).toContain("ZaijiBrush");
    expect(FONT_FAMILY_TOKENS.serif).toContain("ZaijiFangsong");
    expect(FONT_FAMILY_TOKENS.rounded).toContain("ZaijiMarker");
    expect(FONT_FAMILY_TOKENS.mono).toContain("ZaijiMonoNum");
    expect(FONT_STYLE_MODES.map((m) => m.id)).toEqual([
      "modern",
      "onmyoji",
      "serif",
      "rounded",
      "mono",
    ]);

    const host = document.createElement("div");
    applyAppearanceToElement(host, { style: "glass" });
    expect(host.dataset.fontStyle).toBe("modern");
    applyAppearanceToElement(host, { style: "obsidian", fontStyle: "onmyoji" });
    expect(host.dataset.fontStyle).toBe("onmyoji");
    applyAppearanceToElement(host, { style: "obsidian", fontStyle: "mono" });
    expect(host.dataset.fontStyle).toBe("mono");
  });

  it("describeAnnularSector、八向自适应张角与 computeFanLayout 边界完备", () => {
    expect(describeAnnularSector(80, 80, 30, 90, 0, 240)).toContain(
      "A 90 90 0 1 1",
    );
    expect(describeAnnularSector(80, 80, 30, 90, 10, 11)).toContain("Z");

    expect(resolveAdaptiveFanArc(10, 10, 800, 600, 120).bisectorDeg).toBe(45);
    expect(resolveAdaptiveFanArc(790, 10, 800, 600, 120).bisectorDeg).toBe(135);
    expect(resolveAdaptiveFanArc(10, 590, 800, 600, 120).bisectorDeg).toBe(-45);
    expect(resolveAdaptiveFanArc(790, 590, 800, 600, 120).bisectorDeg).toBe(
      -135,
    );
    expect(resolveAdaptiveFanArc(400, 10, 800, 600, 120).bisectorDeg).toBe(90);
    expect(resolveAdaptiveFanArc(10, 300, 800, 600, 120).bisectorDeg).toBe(0);
    expect(resolveAdaptiveFanArc(790, 300, 800, 600, 120).bisectorDeg).toBe(
      180,
    );
    expect(resolveAdaptiveFanArc(400, 400, 800, 600, 120).bisectorDeg).toBe(
      -90,
    );

    expect(
      computeFanLayout({
        anchorPoint: { x: 100, y: 100 },
        viewportWidth: 500,
        viewportHeight: 400,
        count: 0,
      }).blades,
    ).toHaveLength(0);
    expect(
      computeFanLayout({
        anchorPoint: { x: 250, y: 200 },
        viewportWidth: 500,
        viewportHeight: 400,
        count: 1,
      }).blades,
    ).toHaveLength(1);
    expect(
      computeFanLayout({
        anchorPoint: { x: 250, y: 200 },
        viewportWidth: 500,
        viewportHeight: 400,
        count: 4,
        spread: "ring",
      }).blades,
    ).toHaveLength(4);
    expect(
      computeFanLayout({
        anchorPoint: { x: 250, y: 200 },
        viewportWidth: 500,
        viewportHeight: 400,
        count: 8,
      }).blades,
    ).toHaveLength(8);
  });

  it("FanMenu 支持内联/Portal 挂载、扇叶悬停点击、二级子扇面与全键盘导航", () => {
    const onClose = vi.fn();
    const onWork = vi.fn();
    const onSub = vi.fn();

    const { rerender } = render(
      <FanMenu
        open={false}
        anchorPoint={{ x: 200, y: 200 }}
        onClose={onClose}
        items={[]}
      />,
    );
    expect(screen.queryByRole("menu")).toBeNull();

    rerender(
      <FanMenu
        open
        inline
        anchorPoint={{ x: 200, y: 200 }}
        onClose={onClose}
        items={[{ id: "only-dis", label: "全禁用", disabled: true }]}
      />,
    );
    fireEvent.keyDown(screen.getByRole("menu"), { key: "ArrowRight" });

    rerender(
      <FanMenu
        open
        inline
        centerIcon={<UiIcon name="star" size="sm" />}
        centerLabel="不知火"
        anchorPoint={{ x: 240, y: 240 }}
        onClose={onClose}
        items={[
          {
            id: "work",
            label: "工作台",
            icon: <UiIcon name="home" size="sm" />,
            onSelect: onWork,
          },
          { id: "dis", label: "不可用", disabled: true },
          {
            id: "sub",
            label: "切换形象",
            children: [{ id: "c1", label: "少时之约", onSelect: onSub }],
          },
          { id: "quit", label: "退出", danger: true, onSelect: onWork },
        ]}
      />,
    );

    const menu = screen.getByRole("menu");
    const paths = menu.querySelectorAll("path.z-fan-sector");
    fireEvent.mouseEnter(paths[1]!);
    fireEvent.click(paths[1]!);
    expect(onWork).not.toHaveBeenCalled();

    fireEvent.mouseEnter(paths[0]!);
    fireEvent.click(paths[0]!);
    expect(onWork).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();

    const subBtn = screen.getByRole("menuitem", { name: /切换形象/ });
    fireEvent.mouseEnter(subBtn);
    fireEvent.keyDown(menu, { key: "ArrowRight" });
    fireEvent.keyDown(menu, { key: "ArrowLeft" });
    fireEvent.keyDown(menu, { key: "Enter" });
    expect(screen.getByRole("menuitem", { name: "少时之约" })).toBeTruthy();

    fireEvent.keyDown(screen.getByRole("menu"), { key: "Backspace" });
    expect(screen.getByRole("menuitem", { name: /切换形象/ })).toBeTruthy();

    fireEvent.click(screen.getByRole("menuitem", { name: /切换形象/ }));
    fireEvent.click(screen.getByRole("button", { name: /返回上级菜单/ }));
    fireEvent.click(screen.getByRole("menuitem", { name: /切换形象/ }));
    fireEvent.keyDown(screen.getByRole("menu"), { key: " " });
    expect(onSub).toHaveBeenCalledTimes(1);

    rerender(
      <FanMenu
        open
        anchorPoint={{ x: 300, y: 300 }}
        onClose={onClose}
        items={[{ id: "w", label: "桌面端项", onSelect: onWork }]}
      />,
    );
    const portalMenu = screen.getByRole("menu");
    fireEvent.click(screen.getByRole("menuitem", { name: "桌面端项" }));
    fireEvent.mouseDown(portalMenu);
    fireEvent.mouseDown(document.body);
    fireEvent.keyDown(document, { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: "收起" }));
    expect(onClose).toHaveBeenCalledTimes(4);
  });
});
