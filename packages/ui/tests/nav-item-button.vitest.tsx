/** @file 验证侧边导航专用按钮原语 NavItemButton、NavMenu 与 5 档开源字风/字号缩放偏好挂载。 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  FONT_FAMILY_TOKENS,
  FONT_SCALE_FACTORS,
  FONT_SCALE_PRESETS,
  FONT_STYLE_MODES,
  NavItemButton,
  NavMenu,
  UiIcon,
  applyAppearanceToElement,
  isFontScaleMode,
  isFontStyleMode,
} from "../src/index.ts";

describe("@zaiji/ui NavItemButton、NavMenu 与字风/字号缩放核验", () => {
  afterEach(cleanup);

  it("NavItemButton 渲染 .z-nav-item 且不混入 .z-btn，正确区分主项/子项、选中态与折叠态", () => {
    const onSelectPrimary = vi.fn();
    const onSelectSub = vi.fn();

    render(
      <div>
        <NavItemButton
          active
          icon={<UiIcon name="home" size="sm" />}
          trailing={<span data-testid="badge">3</span>}
          onClick={onSelectPrimary}
        >
          工作台
        </NavItemButton>
        <NavItemButton
          level="sub"
          active
          icon={<UiIcon name="calendar" size="sm" />}
          onClick={onSelectSub}
        >
          御魂日历
        </NavItemButton>
        <NavItemButton
          aria-expanded={true}
          active
          icon={<UiIcon name="folder" size="sm" />}
        >
          数据工具
        </NavItemButton>
        <NavItemButton
          collapsed
          aria-label="设置"
          icon={<UiIcon name="star" size="sm" />}
        >
          设置
        </NavItemButton>
      </div>,
    );

    const primaryBtn = screen.getByRole("button", { name: /工作台/ });
    expect(primaryBtn.className).toContain("z-nav-item");
    expect(primaryBtn.className).not.toContain("z-btn");
    expect(primaryBtn.getAttribute("data-active")).toBe("true");
    expect(primaryBtn.getAttribute("aria-current")).toBe("page");
    expect(screen.getByTestId("badge")).toBeTruthy();

    const subBtn = screen.getByRole("button", { name: "御魂日历" });
    expect(subBtn.className).toContain("z-nav-subitem");
    expect(subBtn.className).not.toContain("z-btn");
    expect(subBtn.getAttribute("data-level")).toBe("sub");
    expect(subBtn.getAttribute("aria-current")).toBe("page");

    const groupBtn = screen.getByRole("button", { name: "数据工具" });
    expect(groupBtn.getAttribute("aria-expanded")).toBe("true");
    expect(groupBtn.getAttribute("aria-current")).toBeNull();

    const collapsedBtn = screen.getByRole("button", { name: "设置" });
    expect(collapsedBtn.getAttribute("data-collapsed")).toBe("true");
    expect(collapsedBtn.querySelector(".z-nav-item-label")).toBeNull();

    fireEvent.click(primaryBtn);
    fireEvent.click(subBtn);
    expect(onSelectPrimary).toHaveBeenCalledTimes(1);
    expect(onSelectSub).toHaveBeenCalledTimes(1);
  });

  it("NavMenu 多级展开子项复用 .z-nav-subitem 且无硬编码 12.5px 字体覆写", () => {
    const onSelect = vi.fn();
    render(
      <NavMenu
        activeId="soul-calendar"
        onSelect={onSelect}
        items={[
          {
            id: "tools",
            label: "实用工具",
            group: "核心",
            icon: <UiIcon name="folder" size="sm" />,
            children: [
              {
                id: "soul-calendar",
                label: "御魂日历",
                icon: <UiIcon name="calendar" size="sm" />,
              },
              {
                id: "realm-card",
                label: "结界卡合成",
                icon: <UiIcon name="star" size="sm" />,
              },
            ],
          },
        ]}
      />,
    );

    const activeChild = screen.getByRole("button", { name: "御魂日历" });
    expect(activeChild.className).toContain("z-nav-subitem");
    expect(activeChild.getAttribute("aria-current")).toBe("page");
    expect(activeChild.style.fontSize).toBe("");

    fireEvent.click(screen.getByRole("button", { name: "结界卡合成" }));
    expect(onSelect).toHaveBeenCalledWith("realm-card");
  });

  it("5 档开源字风与 4 档字号缩放预设、类型守卫及 applyAppearanceToElement DOM 注入完整生效", () => {
    expect(FONT_FAMILY_TOKENS.serif).toContain("ZaijiFangsong");
    expect(FONT_STYLE_MODES.map((m) => m.id)).toEqual([
      "modern",
      "onmyoji",
      "serif",
      "rounded",
      "mono",
    ]);
    expect(FONT_SCALE_PRESETS.map((s) => s.id)).toEqual([
      "sm",
      "md",
      "lg",
      "xl",
    ]);
    expect(FONT_SCALE_FACTORS).toEqual({ sm: 0.92, md: 1, lg: 1.08, xl: 1.16 });
    expect(isFontStyleMode("modern")).toBe(true);
    expect(isFontStyleMode("onmyoji")).toBe(true);
    expect(isFontStyleMode("serif")).toBe(true);
    expect(isFontStyleMode("rounded")).toBe(true);
    expect(isFontStyleMode("mono")).toBe(true);
    expect(isFontStyleMode("unknown")).toBe(false);
    expect(isFontStyleMode("")).toBe(false);
    expect(isFontStyleMode(null)).toBe(false);
    expect(isFontStyleMode(undefined)).toBe(false);
    expect(isFontStyleMode(123)).toBe(false);
    expect(isFontScaleMode("lg")).toBe(true);
    expect(isFontScaleMode("xl")).toBe(true);
    expect(isFontScaleMode("xxl")).toBe(false);

    const host = document.createElement("div");
    applyAppearanceToElement(host, { style: "glass" });
    expect(host.dataset.fontStyle).toBe("modern");
    expect(host.dataset.fontScale).toBe("md");
    expect(host.style.getPropertyValue("--z-font-scale")).toBe("1");

    applyAppearanceToElement(host, {
      style: "obsidian",
      fontStyle: "serif",
      fontScale: "lg",
    });
    expect(host.dataset.fontStyle).toBe("serif");
    expect(host.dataset.fontScale).toBe("lg");
    expect(host.style.getPropertyValue("--z-font-scale")).toBe("1.08");

    applyAppearanceToElement(host, {
      style: "journal",
      fontStyle: "rounded",
      fontScale: "xl",
    });
    expect(host.dataset.fontStyle).toBe("rounded");
    expect(host.dataset.fontScale).toBe("xl");
    expect(host.style.getPropertyValue("--z-font-scale")).toBe("1.16");

    applyAppearanceToElement(host, {
      style: "obsidian",
      fontStyle: "mono",
      fontScale: "sm",
    });
    expect(host.dataset.fontStyle).toBe("mono");
    expect(host.dataset.fontScale).toBe("sm");
    expect(host.style.getPropertyValue("--z-font-scale")).toBe("0.92");
  });
});
