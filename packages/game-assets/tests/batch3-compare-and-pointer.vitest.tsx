/** @file 批次 3 @zaiji/game-assets 回归单测：多角色对比诚实四态（严禁 undefined 伪造为 0）与磁贴指针捕获释放闭环。 */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import {
  MonitorLayoutCanvas,
  MultiAccountCompareDialog,
  type AccountCompareRow,
} from "../src/index.ts";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

describe("@zaiji/game-assets 批次 3 诚实四态与指针捕获释放回归", () => {
  it("MultiAccountCompareDialog 严格区分 ready 下的真实 0 与 undefined（未知），绝不将缺省值伪造为 0", () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    const rows: readonly AccountCompareRow[] = [
      {
        metricLabel: "真实零勾玉",
        valuesByAccount: {
          accZero: { state: "ready", value: 0 },
          accUndef: { state: "ready", value: undefined },
        },
      },
      {
        metricLabel: "有效正值",
        valuesByAccount: {
          accZero: { state: "ready", value: 3280 },
          accUndef: { state: "unknown" },
        },
      },
    ];

    try {
      act(() => {
        root.render(
          <MultiAccountCompareDialog
            open
            onClose={() => undefined}
            accounts={[
              { id: "accZero", name: "零值号" },
              { id: "accUndef", name: "缺值号" },
            ]}
            rows={rows}
          />,
        );
      });

      const cells = Array.from(document.body.querySelectorAll("tbody tr")).map(
        (tr) =>
          Array.from(tr.querySelectorAll("td")).map(
            (td) => td.textContent?.trim() ?? "",
          ),
      );
      expect(cells).toEqual([
        ["真实零勾玉", "0", "未知"],
        ["有效正值", "3280", "未知"],
      ]);
    } finally {
      act(() => root.unmount());
      host.remove();
    }
  });

  it("MonitorLayoutCanvas 在手势完成或取消时按 hasPointerCapture 状态闭环调用 releasePointerCapture", () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);

    try {
      act(() => {
        root.render(
          <MonitorLayoutCanvas
            monitorName="显示器 #1"
            resolutionText="1920×1080"
            screenWidth={1920}
            screenHeight={1080}
            workArea={{ x: 0, y: 0, width: 1920, height: 1040 }}
            onMoveTile={() => undefined}
            tiles={[
              { id: "w1", label: "#1", x: 0, y: 0, width: 960, height: 520 },
            ]}
          />,
        );
      });

      const tile = host.querySelector('[data-tile-id="w1"]') as HTMLElement;
      let captured = false;
      const setPointerCapture = vi.fn(() => {
        captured = true;
      });
      const hasPointerCapture = vi.fn(() => captured);
      const releasePointerCapture = vi.fn(() => {
        captured = false;
      });
      Object.defineProperties(tile, {
        setPointerCapture: { configurable: true, value: setPointerCapture },
        hasPointerCapture: { configurable: true, value: hasPointerCapture },
        releasePointerCapture: {
          configurable: true,
          value: releasePointerCapture,
        },
      });

      // 1. 持有捕获时结束手势 -> 正常调用 releasePointerCapture
      act(() => {
        tile.dispatchEvent(
          new MouseEvent("pointerdown", {
            bubbles: true,
            clientX: 10,
            clientY: 10,
          }),
        );
      });
      expect(setPointerCapture).toHaveBeenCalledTimes(1);
      act(() => {
        tile.dispatchEvent(
          new MouseEvent("pointerup", {
            bubbles: true,
            clientX: 10,
            clientY: 10,
          }),
        );
      });
      expect(hasPointerCapture).toHaveBeenCalledTimes(1);
      expect(releasePointerCapture).toHaveBeenCalledTimes(1);

      // 2. 浏览器已提前释放捕获（hasPointerCapture 返回 false）-> 不重复调用 releasePointerCapture
      act(() => {
        tile.dispatchEvent(
          new MouseEvent("pointerdown", {
            bubbles: true,
            clientX: 10,
            clientY: 10,
          }),
        );
      });
      captured = false;
      act(() => {
        window.dispatchEvent(new Event("blur"));
      });
      expect(hasPointerCapture).toHaveBeenCalledTimes(2);
      expect(releasePointerCapture).toHaveBeenCalledTimes(1);
    } finally {
      act(() => root.unmount());
      host.remove();
    }
  });
});
