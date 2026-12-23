/** @file 验证 NavFlyoutMenu 浮层子菜单、折叠态 NavMenu 父分组高亮及 UiIcon(sidebar-expand)。 */
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  NavFlyoutMenu,
  NavMenu,
  Sidebar,
  UiIcon,
  type NavMenuItem,
} from "../src/index.ts";

/** 为测试 DOM 元素注入受控几何矩形。 */
function mockRect(el: Element, box: Partial<DOMRect>): void {
  const left = box.left ?? 0;
  const top = box.top ?? 0;
  const width = box.width ?? 52;
  const height = box.height ?? 40;
  vi.spyOn(el, "getBoundingClientRect").mockReturnValue({
    left,
    top,
    width,
    height,
    right: box.right ?? left + width,
    bottom: box.bottom ?? top + height,
    x: left,
    y: top,
    toJSON: () => ({}),
  });
}

describe("@zaiji/ui NavFlyoutMenu、折叠态 NavMenu 与 sidebar-expand 图标", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    cleanup();
  });

  it("NavFlyoutMenu 支持悬停 120ms 宽限、点击切换、Portal 渲染、选中关闭及 Esc/外点/滚动关闭", () => {
    vi.useFakeTimers();
    const onSelect = vi.fn();
    const { container } = render(
      <div>
        <NavFlyoutMenu
          label="数据分析"
          onSelect={onSelect}
          items={[
            { id: "soul-calc", label: "御魂计算", active: true },
            { id: "soul-clean", label: "御魂整理" },
          ]}
        >
          <button type="button" aria-label="数据分析">
            ◈
          </button>
        </NavFlyoutMenu>
        <button type="button">外部区域</button>
      </div>,
    );

    const triggerBtn = screen.getByRole("button", { name: "数据分析" });
    const triggerWrap = triggerBtn.parentElement!;
    expect(triggerWrap.style.display).toBe("flex");
    expect(triggerWrap.style.width).toBe("100%");
    mockRect(triggerWrap, { left: 8, top: 740, width: 52, height: 40 });

    fireEvent.mouseEnter(triggerWrap);
    const flyout = screen.getByRole("group", { name: "数据分析" });
    expect(flyout.parentElement).toBe(document.body);
    expect(container.contains(flyout)).toBe(false);
    expect(flyout.className).toContain("z-floating-panel");
    expect(flyout.className).toContain("z-nav-flyout");
    expect(flyout.style.left).toBe("74px");

    fireEvent.mouseLeave(triggerWrap);
    act(() => {
      vi.advanceTimersByTime(60);
    });
    fireEvent.mouseEnter(flyout);
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(screen.getByRole("group", { name: "数据分析" })).toBeTruthy();

    fireEvent.mouseLeave(flyout);
    act(() => {
      vi.advanceTimersByTime(120);
    });
    expect(screen.queryByRole("group", { name: "数据分析" })).toBeNull();

    fireEvent.click(triggerBtn);
    expect(screen.getByRole("group", { name: "数据分析" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "御魂整理" }));
    expect(onSelect).toHaveBeenCalledWith("soul-clean");
    expect(screen.queryByRole("group", { name: "数据分析" })).toBeNull();

    fireEvent.click(triggerBtn);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("group", { name: "数据分析" })).toBeNull();

    fireEvent.click(triggerBtn);
    fireEvent.mouseDown(screen.getByRole("button", { name: "外部区域" }));
    expect(screen.queryByRole("group", { name: "数据分析" })).toBeNull();

    fireEvent.click(triggerBtn);
    fireEvent.scroll(screen.getByRole("group", { name: "数据分析" }));
    expect(screen.getByRole("group", { name: "数据分析" })).toBeTruthy();
    fireEvent.scroll(window);
    expect(screen.queryByRole("group", { name: "数据分析" })).toBeNull();
  });

  it("NavMenu 折叠态激活子项高亮父分组并弹出浮层，UiIcon(sidebar-expand) 与 Sidebar 图标成对切换", () => {
    const onSelect = vi.fn();
    const items: readonly NavMenuItem[] = [
      { id: "home", label: "庭院", icon: <UiIcon name="home" /> },
      {
        id: "cultivation",
        label: "养成",
        icon: <UiIcon name="star" />,
        children: [
          { id: "shikigami", label: "式神录", icon: <UiIcon name="user" /> },
          { id: "souls", label: "御魂仓", icon: <UiIcon name="puzzle" /> },
        ],
      },
    ];

    const { rerender } = render(
      <div>
        <UiIcon name="sidebar-expand" size="sm" label="展开侧边栏图示" />
        <NavMenu
          items={items}
          activeId="shikigami"
          onSelect={onSelect}
          collapsed
        />
      </div>,
    );

    const expandSvg = screen.getByRole("img", { name: "展开侧边栏图示" });
    expect(expandSvg.querySelector("rect")).toBeTruthy();
    expect(expandSvg.querySelector("path")?.getAttribute("d")).toContain(
      "12 10",
    );

    const parentBtn = screen.getByRole("button", { name: "养成" });
    expect(parentBtn.getAttribute("data-active")).toBe("true");
    const leafBtn = screen.getByRole("button", { name: "庭院" });
    expect(leafBtn.parentElement?.style.width).toBe("100%");

    fireEvent.mouseEnter(parentBtn.parentElement!);
    expect(screen.getByRole("group", { name: "养成" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "御魂仓" }));
    expect(onSelect).toHaveBeenCalledWith("souls");

    rerender(
      <Sidebar
        items={items}
        activeId="home"
        onSelect={onSelect}
        collapsed
        onToggleCollapse={() => undefined}
      />,
    );
    const toggleBtn = screen.getByRole("button", { name: "展开侧边导航" });
    expect(toggleBtn.querySelector("path")?.getAttribute("d")).toContain(
      "12 10",
    );
  });
});
