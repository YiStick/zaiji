/** @file PR-09C 回归单测：MonitorLayoutCanvas 指针捕获异常容错、flushSync 竞态禁提、异源触控隔离与卸载释放。 */
import { act } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { MonitorLayoutCanvas } from "../src/index.ts";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

function pointerEvt(
  type: string,
  clientX: number,
  clientY: number,
  pointerId = 1,
): MouseEvent {
  const ev = new MouseEvent(type, { bubbles: true, clientX, clientY });
  Object.defineProperty(ev, "pointerId", { value: pointerId });
  return ev;
}

describe("PR-09C @zaiji/game-assets 指针捕获异常隔离与磁贴生命周期清理", () => {
  it("捕获抛异常不崩，磁贴失坐标/撤回回调/flushSync 禁用在被动 Effect 前松手不误提交，且异源 pointercancel 不打断主拖拽", () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    const onMoveTile = vi.fn();
    const onResizeTile = vi.fn();
    const releaseSpy = vi.fn(() => {
      throw new DOMException("InvalidPointerId", "NotFoundError");
    });

    try {
      act(() => {
        root.render(
          <MonitorLayoutCanvas
            monitorName="显示器 #1"
            resolutionText="1920×1080"
            screenWidth={1920}
            screenHeight={1080}
            workArea={{ x: 0, y: 0, width: 1920, height: 1040 }}
            onMoveTile={onMoveTile}
            onResizeTile={onResizeTile}
            tiles={[
              { id: "w1", label: "#1", x: 0, y: 0, width: 960, height: 520 },
              { id: "w2", label: "#2", x: 960, y: 0, width: 960, height: 520 },
            ]}
          />,
        );
      });
      const work = host.querySelector('[data-monitor-work-area="true"]')!;
      vi.spyOn(work, "getBoundingClientRect").mockReturnValue({
        left: 0,
        top: 0,
        width: 480,
        height: 260,
        right: 480,
        bottom: 260,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      });

      // 1. 异源触控在另一像素磁贴或自身触发 pointerdown(99)+pointercancel(99) 不得打断主指针 pointerId=11 的拖拽
      const tile1 = host.querySelector('[data-tile-id="w1"]') as HTMLElement;
      const tile2 = host.querySelector('[data-tile-id="w2"]') as HTMLElement;
      Object.defineProperties(tile1, {
        setPointerCapture: {
          configurable: true,
          value: () => {
            throw new DOMException("InvalidStateError", "InvalidStateError");
          },
        },
        hasPointerCapture: { configurable: true, value: () => true },
        releasePointerCapture: { configurable: true, value: releaseSpy },
      });
      act(() => {
        tile1.dispatchEvent(pointerEvt("pointerdown", 10, 10, 11));
      });
      act(() => {
        window.dispatchEvent(pointerEvt("pointermove", 58, 36, 11));
        tile2.dispatchEvent(pointerEvt("pointerdown", 300, 30, 99));
        tile2.dispatchEvent(pointerEvt("pointercancel", 300, 30, 99));
        tile1.dispatchEvent(pointerEvt("pointerdown", 58, 36, 99));
        tile1.dispatchEvent(pointerEvt("pointercancel", 58, 36, 99));
        window.dispatchEvent(pointerEvt("pointerup", 58, 36, 11));
      });
      expect(onMoveTile).toHaveBeenCalledTimes(1);
      onMoveTile.mockClear();

      // 2. flushSync 同步禁用（被动 useEffect 尚未冲刷前立即触发原生 pointerup）严禁误提交
      act(() => {
        tile1.dispatchEvent(pointerEvt("pointerdown", 10, 10, 12));
      });
      act(() => {
        window.dispatchEvent(pointerEvt("pointermove", 60, 40, 12));
      });
      flushSync(() => {
        root.render(
          <MonitorLayoutCanvas
            monitorName="显示器 #1"
            resolutionText="1920×1080"
            screenWidth={1920}
            screenHeight={1080}
            workArea={{ x: 0, y: 0, width: 1920, height: 1040 }}
            disabled
            onMoveTile={onMoveTile}
            onResizeTile={onResizeTile}
            tiles={[
              { id: "w1", label: "#1", x: 0, y: 0, width: 960, height: 520 },
            ]}
          />,
        );
      });
      window.dispatchEvent(pointerEvt("pointerup", 60, 40, 12));
      expect(onMoveTile).not.toHaveBeenCalled();

      // 3. 磁贴退回无像素坐标模式及缩放途中撤回 onResizeTile 均立即失效不误提交
      act(() => {
        root.render(
          <MonitorLayoutCanvas
            monitorName="显示器 #1"
            resolutionText="1920×1080"
            screenWidth={1920}
            screenHeight={1080}
            workArea={{ x: 0, y: 0, width: 1920, height: 1040 }}
            onMoveTile={onMoveTile}
            onResizeTile={onResizeTile}
            tiles={[
              { id: "w1", label: "#1", x: 0, y: 0, width: 960, height: 520 },
            ]}
          />,
        );
      });
      const handle1 = host.querySelector(
        '[data-mon-resize="w1"]',
      ) as HTMLElement;
      Object.defineProperties(handle1, {
        setPointerCapture: { configurable: true, value: vi.fn() },
        hasPointerCapture: { configurable: true, value: () => true },
        releasePointerCapture: { configurable: true, value: releaseSpy },
      });
      act(() => {
        handle1.dispatchEvent(pointerEvt("pointerdown", 240, 130, 13));
      });
      act(() => {
        window.dispatchEvent(pointerEvt("pointermove", 280, 160, 13));
      });
      act(() => {
        root.render(
          <MonitorLayoutCanvas
            monitorName="显示器 #1"
            resolutionText="1920×1080"
            screenWidth={1920}
            screenHeight={1080}
            workArea={{ x: 0, y: 0, width: 1920, height: 1040 }}
            onMoveTile={onMoveTile}
            onResizeTile={undefined}
            tiles={[
              {
                id: "w1",
                label: "#1",
                xPct: 0,
                yPct: 0,
                wPct: 50,
                hPct: 50,
              },
            ]}
          />,
        );
      });
      expect(host.innerHTML).not.toContain("NaN");
      act(() => {
        window.dispatchEvent(pointerEvt("pointerup", 280, 160, 13));
      });
      expect(onResizeTile).not.toHaveBeenCalled();
    } finally {
      act(() => root.unmount());
      host.remove();
    }
    expect(releaseSpy).toHaveBeenCalledTimes(1);
  });
});
