/** @file 验证 @zaiji/ui usePresence 浮层退场钩子、三风格动效令牌、Collapse、ProgressBar 与 Accent 通道。 */
import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  Badge,
  Collapse,
  ProgressBar,
  STYLE_MOTION_PRESETS,
  SYSTEM_APPEARANCE_RECIPE,
  Stamp,
  compileAppearance,
  usePresence,
} from "../src/index.ts";

describe("@zaiji/ui 动效系统、usePresence 与 Accent 通道专项核验", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("usePresence 完整覆盖入场、延迟退场卸载、中途重开取消及立即卸载分支", () => {
    vi.useFakeTimers();

    const { result, rerender } = renderHook(
      ({ open, exitMs }: { open: boolean; exitMs: number }) =>
        usePresence(open, exitMs),
      { initialProps: { open: false, exitMs: 160 } },
    );
    expect(result.current.mounted).toBe(false);

    rerender({ open: true, exitMs: 160 });
    expect(result.current.mounted).toBe(true);
    expect(result.current.state).toBe("entering");

    act(() => {
      vi.advanceTimersByTime(20);
    });
    expect(result.current.state).toBe("entered");

    // 开始退场，中途重新打开应取消卸载
    rerender({ open: false, exitMs: 160 });
    expect(result.current.mounted).toBe(true);
    expect(result.current.state).toBe("exiting");

    act(() => {
      vi.advanceTimersByTime(80);
    });
    rerender({ open: true, exitMs: 160 });
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(result.current.mounted).toBe(true);
    expect(result.current.state).toBe("entered");

    // 正常退场至定时结束卸载
    rerender({ open: false, exitMs: 160 });
    expect(result.current.state).toBe("exiting");
    act(() => {
      vi.advanceTimersByTime(160);
    });
    expect(result.current.mounted).toBe(false);

    // exitDurationMs <= 0 立即卸载
    rerender({ open: true, exitMs: 0 });
    expect(result.current.mounted).toBe(true);
    rerender({ open: false, exitMs: 0 });
    expect(result.current.mounted).toBe(false);
  });

  it("usePresence 在 prefers-reduced-motion: reduce 下立即完成卸载", () => {
    const origMatchMedia = window.matchMedia;
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      writable: true,
      value: (query: string) =>
        ({
          matches: query === "(prefers-reduced-motion: reduce)",
          media: query,
          onchange: null,
          addListener: () => undefined,
          removeListener: () => undefined,
          addEventListener: () => undefined,
          removeEventListener: () => undefined,
          dispatchEvent: () => false,
        }) as MediaQueryList,
    });
    try {
      const { result, rerender } = renderHook(
        ({ open }: { open: boolean }) => usePresence(open, 200),
        { initialProps: { open: true } },
      );
      expect(result.current.mounted).toBe(true);
      rerender({ open: false });
      expect(result.current.mounted).toBe(false);
    } finally {
      Object.defineProperty(window, "matchMedia", {
        configurable: true,
        writable: true,
        value: origMatchMedia,
      });
    }
  });

  it("三风格动效性格、Collapse 平滑折叠、ProgressBar 流光与 Badge/Stamp accent 通道生效", () => {
    for (const style of ["glass", "obsidian", "journal"] as const) {
      const compiled = compileAppearance(style, SYSTEM_APPEARANCE_RECIPE);
      expect(compiled.cssVars["--z-motion-enter-dur"]).toBe(
        `${STYLE_MOTION_PRESETS[style].enterMs}ms`,
      );
      expect(compiled.cssVars["--z-motion-exit-dur"]).toBe(
        `${STYLE_MOTION_PRESETS[style].exitMs}ms`,
      );
    }

    const { container } = render(
      <div>
        <Collapse title="折叠标题">折叠内容</Collapse>
        <ProgressBar indeterminate tone="brand" ariaLabel="流光进度" />
        <ProgressBar value={65} tone="accent" ariaLabel="点缀进度" />
        <ProgressBar
          value={3}
          max={15}
          tone="brand"
          className="custom-track"
          ariaLabel="任务进度"
        />
        <ProgressBar
          value={15}
          max={15}
          tone="success"
          ariaLabel="已完成进度"
        />
        <Badge tone="accent">灵光徽章</Badge>
        <Stamp tone="accent">灵光印章</Stamp>
      </div>,
    );

    const region = container.querySelector(".z-collapse-region")!;
    expect(region.getAttribute("data-open")).toBe("false");
    fireEvent.click(screen.getByRole("button", { name: "折叠标题" }));
    expect(region.getAttribute("data-open")).toBe("true");

    const indetBar = container.querySelector(
      '.z-progress-bar[data-indeterminate="true"]',
    );
    expect(indetBar).not.toBeNull();
    const taskTrack = screen.getByRole("progressbar", { name: "任务进度" });
    expect(taskTrack.className).toContain("custom-track");
    expect(taskTrack.getAttribute("aria-valuenow")).toBe("3");
    expect(taskTrack.getAttribute("aria-valuemax")).toBe("15");
    expect(
      taskTrack.querySelector(".z-progress-bar")?.getAttribute("data-active"),
    ).toBe("true");
    const doneTrack = screen.getByRole("progressbar", { name: "已完成进度" });
    expect(
      doneTrack.querySelector(".z-progress-bar")?.getAttribute("data-complete"),
    ).toBe("true");
    expect(screen.getByText("灵光徽章")).toBeTruthy();
    expect(screen.getByText("灵光印章")).toBeTruthy();
  });
});
