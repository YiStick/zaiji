/** @file 验证弹框源点绽放/收回（Dialog & CommandSearch 按钮中心捕获、边缘夹取、退场锁定与键盘/程序兜底）。 */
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
  Button,
  CommandSearch,
  Dialog,
  computeDialogOrigin,
  getUnscaledPanelRect,
  resetDialogOriginRecord,
  resolveDialogOriginPoint,
} from "../src/index.ts";

/** 为测试 DOM 元素注入固定视口矩形。 */
function mockRect(
  el: Element,
  left: number,
  top: number,
  width: number,
  height: number,
): void {
  Object.defineProperty(el, "getBoundingClientRect", {
    configurable: true,
    value: () =>
      ({
        left,
        top,
        right: left + width,
        bottom: top + height,
        width,
        height,
        x: left,
        y: top,
        toJSON: () => ({}),
      }) as DOMRect,
  });
}

describe("@zaiji/ui 弹框源点绽放与收回动效", () => {
  afterEach(() => {
    cleanup();
    resetDialogOriginRecord();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("Dialog/CommandSearch 捕获按钮中心、边缘夹取、退场锁定源点、显式更新与键盘/程序触发兜底", () => {
    vi.useFakeTimers();
    expect(
      computeDialogOrigin(
        { left: 200, top: 100, width: 400, height: 300 },
        { x: -999, y: 9999 },
      ),
    ).toEqual({ x: "-200px", y: "450px" });
    expect(
      computeDialogOrigin(
        { left: 200, top: 100, width: 400, height: 300 },
        null,
      ),
    ).toEqual({ x: "50%", y: "50%" });

    const origRect = HTMLElement.prototype.getBoundingClientRect;
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
      function (this: HTMLElement) {
        if (this.getAttribute("role") === "dialog") {
          return {
            left: 200,
            top: 100,
            right: 600,
            bottom: 400,
            width: 400,
            height: 300,
            x: 200,
            y: 100,
            toJSON: () => ({}),
          } as DOMRect;
        }
        return origRect.call(this);
      },
    );

    function Harness() {
      const [open, setOpen] = useState(false);
      return (
        <div>
          <Button onClick={() => setOpen(true)}>左上按钮</Button>
          <Button onClick={() => undefined}>其他按钮</Button>
          <Dialog open={open} onClose={() => setOpen(false)} title="源点测试">
            内容
          </Dialog>
          <CommandSearch
            items={[{ id: "i1", title: "御魂计算" }]}
            onSelect={() => undefined}
          />
        </div>
      );
    }

    render(<Harness />);
    const triggerBtn = screen.getByRole("button", { name: "左上按钮" });
    const otherBtn = screen.getByRole("button", { name: "其他按钮" });
    mockRect(triggerBtn, 60, 40, 80, 40);
    mockRect(otherBtn, 700, 500, 80, 40);

    fireEvent.click(triggerBtn, { clientX: 70, clientY: 50 });
    const panel = screen.getByRole("dialog");
    expect(panel.style.getPropertyValue("--z-dialog-origin-x")).toBe("-100px");
    expect(panel.style.getPropertyValue("--z-dialog-origin-y")).toBe("-40px");

    fireEvent.click(otherBtn, { clientX: 740, clientY: 520 });
    fireEvent.keyDown(document, { key: "Escape" });
    expect(panel.getAttribute("data-state")).toBe("exiting");
    expect(panel.style.getPropertyValue("--z-dialog-origin-x")).toBe("-100px");
    expect(panel.style.getPropertyValue("--z-dialog-origin-y")).toBe("-40px");

    act(() => {
      vi.advanceTimersByTime(250);
    });
    expect(screen.queryByRole("dialog")).toBeNull();

    resetDialogOriginRecord();
    triggerBtn.focus();
    fireEvent.keyDown(triggerBtn, { key: "Enter" });
    expect(resolveDialogOriginPoint()).toEqual({ x: 100, y: 60 });
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(resolveDialogOriginPoint()).toBeNull();

    const searchBtn = screen.getByRole("button", { name: "搜索组件或路由…" });
    mockRect(searchBtn, 260, 140, 120, 32);
    fireEvent.click(searchBtn, { clientX: 280, clientY: 150 });
    expect(
      screen.getByRole("dialog").style.getPropertyValue("--z-dialog-origin-x"),
    ).toBe("120px");

    const { rerender } = render(
      <Dialog
        open
        originPoint={{ x: 250, y: 150 }}
        onClose={() => undefined}
        title="显式源点"
      >
        显式
      </Dialog>,
    );
    const explicitDialogs = screen.getAllByRole("dialog");
    const explicitPanel = explicitDialogs[explicitDialogs.length - 1]!;
    expect(explicitPanel.style.getPropertyValue("--z-dialog-origin-x")).toBe(
      "50px",
    );
    rerender(
      <Dialog
        open
        originPoint={{ x: 300, y: 180 }}
        onClose={() => undefined}
        title="显式源点"
      >
        显式
      </Dialog>,
    );
    expect(explicitPanel.style.getPropertyValue("--z-dialog-origin-x")).toBe(
      "100px",
    );
  });

  it("getUnscaledPanelRect 在 CSS scale 缩放态下返回 1× 精确矩形，零尺寸时回退 getBoundingClientRect", () => {
    const parent = document.createElement("div");
    mockRect(parent, 10, 20, 800, 600);
    const panel = document.createElement("div");
    mockRect(panel, 340, 240, 96, 72);
    expect(getUnscaledPanelRect(panel)).toEqual({
      left: 340,
      top: 240,
      width: 96,
      height: 72,
    });
    Object.defineProperties(panel, {
      offsetWidth: { configurable: true, value: 400 },
      offsetHeight: { configurable: true, value: 300 },
      offsetLeft: { configurable: true, value: 190 },
      offsetTop: { configurable: true, value: 80 },
      offsetParent: { configurable: true, value: parent },
    });
    expect(getUnscaledPanelRect(panel)).toEqual({
      left: 200,
      top: 100,
      width: 400,
      height: 300,
    });
  });
});
