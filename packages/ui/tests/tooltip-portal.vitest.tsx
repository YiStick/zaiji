/** @file 验证 Portal Tooltip 视口定位、fullWidth 满宽模式、滚动关闭与窗口缩放重算。 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Tooltip } from "../src/index.ts";

/** 为测试 DOM 元素注入受控几何矩形。 */
function mockRect(el: Element, box: Partial<DOMRect>): void {
  const left = box.left ?? 0;
  const top = box.top ?? 0;
  const width = box.width ?? 48;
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

describe("@zaiji/ui Portal Tooltip 视口定位与满宽包装", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    cleanup();
  });

  it("挂载至 document.body 防裁切，支持 fullWidth、right/top/bottom 夹取、scroll 关闭与 resize 重算", () => {
    const { container } = render(
      <div data-testid="clip-box" style={{ overflow: "hidden" }}>
        <Tooltip content="养成总览" placement="right" fullWidth>
          <button type="button">养成</button>
        </Tooltip>
        <Tooltip content="顶部提示" placement="top">
          <button type="button">顶按钮</button>
        </Tooltip>
        <Tooltip content="底部提示" placement="bottom">
          <button type="button">底按钮</button>
        </Tooltip>
      </div>,
    );

    const rightWrap = screen.getByRole("button", {
      name: "养成",
    }).parentElement!;
    expect(rightWrap.style.display).toBe("flex");
    expect(rightWrap.style.width).toBe("100%");
    mockRect(rightWrap, { left: 10, top: 100, width: 48, height: 40 });

    fireEvent.mouseEnter(rightWrap);
    const tip = screen.getByRole("tooltip");
    expect(tip.parentElement).toBe(document.body);
    expect(container.contains(tip)).toBe(false);
    expect(tip.style.position).toBe("fixed");
    expect(tip.getAttribute("data-placement")).toBe("right");
    expect(tip.style.left).toBe("72px");

    mockRect(rightWrap, { left: 20, top: 140, width: 48, height: 40 });
    fireEvent(window, new Event("resize"));
    expect(screen.getByRole("tooltip").style.left).toBe("82px");

    fireEvent.scroll(container);
    expect(screen.queryByRole("tooltip")).toBeNull();

    const topWrap = screen.getByRole("button", {
      name: "顶按钮",
    }).parentElement!;
    expect(topWrap.style.display).toBe("inline-flex");
    mockRect(topWrap, { left: 100, top: 2, width: 40, height: 24 });
    fireEvent.focus(topWrap);
    expect(
      Number.parseInt(screen.getByRole("tooltip").style.top, 10),
    ).toBeGreaterThanOrEqual(8);
    fireEvent.blur(topWrap);
    expect(screen.queryByRole("tooltip")).toBeNull();

    const bottomWrap = screen.getByRole("button", {
      name: "底按钮",
    }).parentElement!;
    mockRect(bottomWrap, { left: 100, top: 200, width: 40, height: 24 });
    fireEvent.mouseEnter(bottomWrap);
    expect(screen.getByRole("tooltip").style.top).toBe("230px");
    fireEvent.mouseLeave(bottomWrap);
    expect(screen.queryByRole("tooltip")).toBeNull();
  });
});
