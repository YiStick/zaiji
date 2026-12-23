/** @file 验证弹框条件卸载退场残影、StrictMode 防误触发、受控首帧同步 exiting 与减弱动效跳过。 */
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { StrictMode, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  Button,
  Dialog,
  resetDialogOriginRecord,
  spawnDialogExitGhost,
} from "../src/index.ts";

/** 为指定元素注入非零布局尺寸，模拟真实浏览器 1× 布局盒。 */
function stubBox(el: HTMLElement, width = 400, height = 300): void {
  Object.defineProperties(el, {
    offsetWidth: { configurable: true, value: width },
    offsetHeight: { configurable: true, value: height },
    offsetLeft: { configurable: true, value: 200 },
    offsetTop: { configurable: true, value: 100 },
  });
}

describe("@zaiji/ui 弹框条件卸载退场残影与受控首帧 exiting", () => {
  afterEach(() => {
    cleanup();
    for (const g of document.querySelectorAll("[data-dialog-exit-ghost]")) {
      g.remove();
    }
    resetDialogOriginRecord();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("受控 Dialog open: true -> false 首帧同步 exiting 且不生成残影；完整 240ms 后卸载", () => {
    vi.useFakeTimers();
    function Controlled() {
      const [open, setOpen] = useState(true);
      return (
        <Dialog
          open={open}
          originPoint={{ x: 100, y: 60 }}
          onClose={() => setOpen(false)}
          title="受控弹框"
        >
          受控内容
        </Dialog>
      );
    }

    render(<Controlled />);
    const panel = screen.getByRole("dialog");
    stubBox(panel);
    act(() => vi.advanceTimersByTime(32));

    fireEvent.click(screen.getByRole("button", { name: "关闭弹窗" }));
    expect(panel.getAttribute("data-state")).toBe("exiting");
    expect(document.querySelector("[data-dialog-exit-ghost]")).toBeNull();

    act(() => vi.advanceTimersByTime(200));
    expect(screen.getByRole("dialog")).toBeTruthy();
    act(() => vi.advanceTimersByTime(50));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.querySelector("[data-dialog-exit-ghost]")).toBeNull();
  });

  it("条件卸载 <Dialog open /> 经 rAF 绘制后生成惰性残影并按 animationend/超时销毁，StrictMode 同步卸载零残影", () => {
    vi.useFakeTimers();
    let rafCbs: FrameRequestCallback[] = [];
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
      rafCbs.push(cb);
      return rafCbs.length;
    });
    vi.spyOn(window, "cancelAnimationFrame").mockImplementation(
      () => undefined,
    );

    const strictRes = render(
      <StrictMode>
        <Dialog
          open
          originPoint={{ x: 100, y: 60 }}
          onClose={() => undefined}
          title="严格模式"
        >
          正文
        </Dialog>
      </StrictMode>,
    );
    stubBox(screen.getByRole("dialog"));
    strictRes.unmount();
    expect(document.querySelector("[data-dialog-exit-ghost]")).toBeNull();

    rafCbs = [];
    function Conditional({ show }: { readonly show: boolean }) {
      return show ? (
        <Dialog
          open
          originPoint={{ x: 100, y: 60 }}
          onClose={() => undefined}
          title="条件卸载弹框"
        >
          <div data-testid="scroll-inner">长列表内容</div>
        </Dialog>
      ) : (
        <Button>底层按钮</Button>
      );
    }

    const { rerender } = render(<Conditional show />);
    const panel = screen.getByRole("dialog");
    stubBox(panel);
    panel.style.setProperty("--z-dialog-origin-x", "-100px");
    panel.style.setProperty("--z-dialog-origin-y", "-40px");
    screen.getByTestId("scroll-inner").parentElement!.scrollTop = 128;

    act(() => rafCbs.forEach((cb) => cb(16)));
    rerender(<Conditional show={false} />);

    expect(screen.queryByRole("dialog")).toBeNull();
    const ghost = document.querySelector<HTMLElement>(
      "[data-dialog-exit-ghost='true']",
    )!;
    expect(ghost).not.toBeNull();
    expect(ghost.getAttribute("aria-hidden")).toBe("true");
    expect(ghost.style.pointerEvents).toBe("none");
    expect(
      ghost.querySelector("[id],[role],[aria-modal],[aria-labelledby]"),
    ).toBeNull();

    const ghostPanel = ghost.querySelector<HTMLElement>(".z-dialog-panel")!;
    expect(ghostPanel.getAttribute("data-state")).toBe("exiting");
    expect(ghostPanel.style.getPropertyValue("--z-dialog-origin-x")).toBe(
      "-100px",
    );
    expect(ghostPanel.style.getPropertyValue("--z-dialog-origin-y")).toBe(
      "-40px",
    );
    expect(
      ghost
        .querySelector<HTMLElement>(".z-backdrop")
        ?.getAttribute("data-state"),
    ).toBe("exiting");
    expect(
      ghost.querySelector<HTMLElement>("[data-testid='scroll-inner']")
        ?.parentElement?.scrollTop,
    ).toBe(128);

    fireEvent.animationEnd(ghostPanel);
    expect(document.querySelector("[data-dialog-exit-ghost]")).toBeNull();

    const wrapper = document.createElement("div");
    const fakePanel = document.createElement("div");
    fakePanel.className = "z-dialog-panel";
    stubBox(fakePanel, 300, 200);
    wrapper.appendChild(fakePanel);
    spawnDialogExitGhost(wrapper, 200);
    expect(document.querySelector("[data-dialog-exit-ghost]")).not.toBeNull();
    act(() => vi.advanceTimersByTime(290));
    expect(document.querySelector("[data-dialog-exit-ghost]")).toBeNull();
  });
});
