/** @file 补齐 @zaiji/ui 弹框退场残影 spawnDialogExitGhost 与触发源点 dialog-origin 边界分支单测。 */
import { fireEvent, render, screen } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { spawnDialogExitGhost } from "../src/common/dialog-exit-ghost.ts";
import {
  resetDialogOriginRecord,
  resolveDialogOriginPoint,
  useDialogOrigin,
} from "../src/common/dialog-origin.ts";

/** 保存测试前原始 matchMedia 实现，测试结束后统一还原。 */
const originalMatchMedia = window.matchMedia;

/** 直接挂载 useDialogOrigin，覆盖 panelRef 为空时的防御返回分支。 */
function NullPanelOriginHarness() {
  const panelRef = useRef<HTMLDivElement>(null);
  useDialogOrigin(panelRef, true, { x: 100, y: 120 });
  return <div data-testid="null-panel-origin" />;
}

describe("@zaiji/ui 弹框退场残影与触发源点边界分支", () => {
  afterEach(() => {
    resetDialogOriginRecord();
    Object.defineProperty(window, "matchMedia", {
      value: originalMatchMedia,
      configurable: true,
      writable: true,
    });
    vi.restoreAllMocks();
    document
      .querySelectorAll("[data-dialog-exit-ghost='true']")
      .forEach((node) => node.remove());
  });

  it("覆盖 spawnDialogExitGhost 减弱动效、零尺寸、滚动还原与幂等清理分支", () => {
    const wrapper = document.createElement("div");
    const panel = document.createElement("div");
    panel.className = "z-dialog-panel";
    const scroller = document.createElement("div");
    scroller.scrollTop = 48;
    panel.appendChild(scroller);
    wrapper.appendChild(panel);

    // 零尺寸面板直接返回 null
    expect(spawnDialogExitGhost(wrapper)).toBeNull();

    Object.defineProperty(panel, "offsetWidth", {
      value: 320,
      configurable: true,
    });
    Object.defineProperty(panel, "offsetHeight", {
      value: 200,
      configurable: true,
    });

    // 减弱动效偏好开启时返回 null
    Object.defineProperty(window, "matchMedia", {
      value: vi.fn(() => ({ matches: true })),
      configurable: true,
      writable: true,
    });
    expect(spawnDialogExitGhost(wrapper)).toBeNull();

    // 正常动效下克隆、忽略子元素 animationend、支持幂等双次 cleanup
    Object.defineProperty(window, "matchMedia", {
      value: vi.fn(() => ({ matches: false })),
      configurable: true,
      writable: true,
    });
    const cleanup = spawnDialogExitGhost(wrapper, 180);
    expect(cleanup).not.toBeNull();
    const ghostPanel = document.querySelector<HTMLElement>(
      "[data-dialog-exit-ghost='true'] .z-dialog-panel",
    );
    const childEvent = new Event("animationend", { bubbles: true });
    ghostPanel?.firstElementChild?.dispatchEvent(childEvent);
    expect(
      document.querySelector("[data-dialog-exit-ghost='true']"),
    ).toBeTruthy();
    cleanup?.();
    cleanup?.();
    expect(
      document.querySelector("[data-dialog-exit-ghost='true']"),
    ).toBeNull();
  });

  it("覆盖 dialog-origin 非按钮点击坐标、input 键盘激活源点与空 panelRef 守卫", () => {
    render(
      <div>
        <div data-testid="plain-area">空白区域</div>
        <input aria-label="源点输入框" />
        <NullPanelOriginHarness />
      </div>,
    );

    const plain = screen.getByTestId("plain-area");
    fireEvent.click(plain, { clientX: 145, clientY: 210 });
    expect(resolveDialogOriginPoint()).toEqual({ x: 145, y: 210 });

    resetDialogOriginRecord();
    const input = screen.getByLabelText("源点输入框");
    vi.spyOn(input, "getBoundingClientRect").mockReturnValue({
      left: 100,
      top: 50,
      width: 120,
      height: 30,
      right: 220,
      bottom: 80,
      x: 100,
      y: 50,
      toJSON: () => ({}),
    });
    input.focus();
    fireEvent.keyDown(document, { key: "Enter" });
    expect(resolveDialogOriginPoint()).toEqual({ x: 160, y: 65 });
  });
});
