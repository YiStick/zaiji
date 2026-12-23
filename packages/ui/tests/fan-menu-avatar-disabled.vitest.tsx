/** @file 验证 FanMenu 圆心自定义头像枢轴（centerAvatar）与禁用扇叶防误触/键盘跳过行为。 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FanMenu, UiIcon, computeFanLayout } from "../src/index.ts";
import { FanMenuStage } from "../src/common/FanMenuStage.tsx";

afterEach(cleanup);

describe("@zaiji/ui FanMenu centerAvatar 与禁用扇叶保护", () => {
  it("主扇面传入 centerAvatar 渲染头像与名称胶囊，进入二级子扇面切回返回按钮且取消 data-has-avatar", () => {
    const onSubSelect = vi.fn();
    const onClose = vi.fn();

    render(
      <FanMenu
        open
        inline
        anchorPoint={{ x: 240, y: 240 }}
        centerLabel="不知火"
        centerAvatar={<img src="/assets/shikigami/330.png" alt="不知火头像" />}
        onClose={onClose}
        items={[
          {
            id: "skins",
            label: "切换形象",
            icon: <UiIcon name="star" size="sm" />,
            children: [{ id: "s1", label: "蝶步韶华", onSelect: onSubSelect }],
          },
        ]}
      />,
    );

    const hub = screen.getByRole("button", { name: "不知火" });
    expect(hub.getAttribute("data-has-avatar")).toBe("true");
    expect(hub.getAttribute("title")).toBe("不知火");
    expect(hub.querySelector(".z-fan-hub-avatar img")).toBeTruthy();
    expect(screen.getByAltText("不知火头像")).toBeTruthy();
    expect(hub.querySelector(".z-fan-hub-caption")?.textContent).toBe("不知火");

    fireEvent.click(screen.getByRole("menuitem", { name: "切换形象" }));
    const backHub = screen.getByRole("button", {
      name: /返回上级菜单（当前：切换形象）/,
    });
    expect(backHub.getAttribute("data-has-avatar")).toBeNull();
    expect(backHub.querySelector(".z-fan-hub-avatar")).toBeNull();
    expect(backHub.querySelector(".z-fan-hub-caption")).toBeNull();
    expect(backHub.textContent).toContain("返回");

    fireEvent.click(backHub);
    const restoredHub = screen.getByRole("button", { name: "不知火" });
    expect(restoredHub.getAttribute("data-has-avatar")).toBe("true");
    expect(restoredHub.querySelector(".z-fan-hub-caption")?.textContent).toBe(
      "不知火",
    );
  });

  it("禁用扇叶点击不触发 onSelect/onTriggerItem、悬停不激活且方向键自动跳过", () => {
    const onDisabledFirst = vi.fn();
    const onDisabledMid = vi.fn();
    const onEnabledA = vi.fn();
    const onEnabledB = vi.fn();

    render(
      <FanMenu
        open
        inline
        anchorPoint={{ x: 260, y: 260 }}
        onClose={vi.fn()}
        items={[
          {
            id: "front-off",
            label: "前置窗口（未启动）",
            disabled: true,
            onSelect: onDisabledFirst,
          },
          { id: "home", label: "工作台", onSelect: onEnabledA },
          {
            id: "locked",
            label: "功能锁定",
            disabled: true,
            onSelect: onDisabledMid,
          },
          { id: "settings", label: "偏好设置", onSelect: onEnabledB },
        ]}
      />,
    );

    const menu = screen.getByRole("menu");
    const sectors = menu.querySelectorAll("path.z-fan-sector");
    const nodes = menu.querySelectorAll("button.z-fan-node");

    // 首位禁用时，初始焦点自动落在首个可用扇叶（索引 1）
    expect(sectors[0]?.getAttribute("data-disabled")).toBe("true");
    expect(sectors[0]?.getAttribute("data-active")).toBe("false");
    expect(nodes[0]?.getAttribute("data-active")).toBe("false");
    expect(sectors[1]?.getAttribute("data-active")).toBe("true");
    expect(nodes[1]?.getAttribute("data-active")).toBe("true");

    // 悬停与点击禁用扇叶（SVG sector 与 node button）均不激活、不触发
    fireEvent.mouseEnter(sectors[0]!);
    fireEvent.click(sectors[0]!);
    fireEvent.mouseEnter(nodes[2]!);
    fireEvent.click(nodes[2]!);
    expect(sectors[0]?.getAttribute("data-active")).toBe("false");
    expect(sectors[2]?.getAttribute("data-active")).toBe("false");
    expect(onDisabledFirst).not.toHaveBeenCalled();
    expect(onDisabledMid).not.toHaveBeenCalled();

    // 键盘方向键自动跳过索引 2 与索引 0
    fireEvent.keyDown(menu, { key: "ArrowRight" });
    expect(sectors[3]?.getAttribute("data-active")).toBe("true");
    expect(sectors[2]?.getAttribute("data-active")).toBe("false");
    fireEvent.keyDown(menu, { key: "Enter" });
    expect(onEnabledB).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(menu, { key: "ArrowLeft" });
    expect(sectors[3]?.getAttribute("data-active")).toBe("true");
    fireEvent.keyDown(menu, { key: "ArrowDown" });
    expect(sectors[1]?.getAttribute("data-active")).toBe("true");
    fireEvent.keyDown(menu, { key: " " });
    expect(onEnabledA).toHaveBeenCalledTimes(1);
    expect(onDisabledFirst).not.toHaveBeenCalled();
    expect(onDisabledMid).not.toHaveBeenCalled();
  });

  it("FanMenuStage 直接点击禁用扇面与节点按钮绝不回调 onTriggerItem 与 onHoverIndex", () => {
    const onHoverIndex = vi.fn();
    const onTriggerItem = vi.fn();
    const items = [
      { id: "d1", label: "前置窗口（未启动）", disabled: true },
      { id: "e1", label: "打开庭院" },
    ] as const;
    const layout = computeFanLayout({
      anchorPoint: { x: 200, y: 200 },
      viewportWidth: 800,
      viewportHeight: 600,
      count: items.length,
    });

    const { container } = render(
      <FanMenuStage
        layout={layout}
        items={items}
        activeIdx={0}
        hasSubmenuStack={false}
        centerLabel="不知火"
        onHoverIndex={onHoverIndex}
        onTriggerItem={onTriggerItem}
        onHubClick={vi.fn()}
      />,
    );

    const disabledSector = container.querySelectorAll("path.z-fan-sector")[0]!;
    const disabledNode = container.querySelectorAll("button.z-fan-node")[0]!;
    expect(disabledSector.getAttribute("data-disabled")).toBe("true");
    expect(disabledSector.getAttribute("data-active")).toBe("false");
    expect(disabledNode.getAttribute("data-active")).toBe("false");

    fireEvent.mouseEnter(disabledSector);
    fireEvent.click(disabledSector);
    fireEvent.mouseEnter(disabledNode);
    fireEvent.click(disabledNode);

    expect(onHoverIndex).not.toHaveBeenCalled();
    expect(onTriggerItem).not.toHaveBeenCalled();
  });
});
