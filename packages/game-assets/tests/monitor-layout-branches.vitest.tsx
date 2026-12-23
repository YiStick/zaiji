/** @file 补齐 MonitorLayoutCanvas 实测虚线叠层、紧凑顶栏、空前置条与手势守卫 DOM 分支单测。 */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import {
  MonitorActualOutlines,
  MonitorTaskbarBand,
} from "../src/components/MonitorActualOutlines.tsx";
import { MonitorTilePicker } from "../src/components/MonitorTilePicker.tsx";
import { MonitorLayoutCanvas } from "../src/index.ts";

describe("@zaiji/game-assets MonitorLayoutCanvas DOM 边界分支核验", () => {
  it("覆盖实测虚线叠层、顶部/零任务栏、headerActions、只读与取消手势守卫", () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    const onMoveTile = vi.fn();
    const onResizeTile = vi.fn();
    try {
      act(() => {
        root.render(
          <>
            <MonitorActualOutlines
              outlines={[
                {
                  id: "r1",
                  x: 10,
                  y: 20,
                  width: 800,
                  height: 450,
                  insetBorders: { left: 8, top: 0, right: 8, bottom: 8 },
                },
                { id: "r2", x: 0, y: 0, width: 400, height: 300 },
              ]}
              workArea={{ x: 0, y: 0, width: 1920, height: 1040 }}
            />
            <MonitorTaskbarBand
              screenHeight={1080}
              workArea={{ x: 0, y: 40, width: 1920, height: 1040 }}
              compact
            />
            <MonitorTaskbarBand
              screenHeight={1080}
              workArea={{ x: 0, y: 0, width: 1920, height: 1080 }}
              compact={false}
            />
            <MonitorTilePicker items={[{ id: "only", label: "仅一项" }]} />
            <MonitorLayoutCanvas
              monitorName="副屏"
              resolutionText="1920×1080"
              screenWidth={1920}
              screenHeight={1080}
              workArea={{ x: 0, y: 0, width: 1920, height: 1040 }}
              compact
              showSelectedInfo
              activeTileId="w1"
              headerActions={<button type="button">放大编辑</button>}
              onMoveTile={onMoveTile}
              onResizeTile={onResizeTile}
              tiles={[
                {
                  id: "w1",
                  label: "主号",
                  x: 0,
                  y: 0,
                  width: 960,
                  height: 540,
                },
                {
                  id: "w-pct",
                  label: "百分比窗",
                  xPct: 50,
                  yPct: 50,
                  wPct: 20,
                  hPct: 20,
                },
              ]}
            />
            <MonitorLayoutCanvas
              monitorName="只读屏"
              resolutionText="1920×1080"
              screenWidth={1920}
              screenHeight={1080}
              workArea={{ x: 0, y: 0, width: 1920, height: 1040 }}
              tiles={[
                {
                  id: "ro1",
                  label: "只读",
                  x: 0,
                  y: 0,
                  width: 640,
                  height: 360,
                },
              ]}
            />
          </>,
        );
      });
      expect(host.querySelector('[data-actual-window="r1"]')).not.toBeNull();
      expect(host.querySelector('[data-actual-window="r2"]')).not.toBeNull();
      expect(host.textContent).toContain("任务栏避让区（40px）");
      expect(host.textContent).toContain("放大编辑");
      expect(host.querySelector(".z-monitor-picker-wrap")).toBeNull();

      const workArea = host.querySelector('[data-monitor-work-area="true"]')!;
      vi.spyOn(workArea, "getBoundingClientRect").mockReturnValue({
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
      const tile = host.querySelector('[data-tile-id="w1"]') as HTMLElement;
      const pctTile = host.querySelector(
        '[data-tile-id="w-pct"]',
      ) as HTMLElement;
      const roTile = host.querySelector('[data-tile-id="ro1"]') as HTMLElement;
      const resizeHandle = host.querySelector(
        '[data-mon-resize="w1"]',
      ) as HTMLElement;
      act(() => resizeHandle.click());
      // 覆盖只读无回调、缺像素坐标、空移动与卡片直接 pointercancel 守卫。
      act(() => {
        roTile.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
        pctTile.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
        tile.dispatchEvent(new MouseEvent("pointermove", { bubbles: true }));
        tile.dispatchEvent(
          new MouseEvent("pointerdown", {
            bubbles: true,
            clientX: 10,
            clientY: 10,
          }),
        );
        tile.dispatchEvent(new MouseEvent("pointercancel", { bubbles: true }));
      });
      // window 级 pointermove + pointercancel 取消手势不提交。
      act(() => {
        tile.dispatchEvent(
          new MouseEvent("pointerdown", {
            bubbles: true,
            clientX: 10,
            clientY: 10,
          }),
        );
      });
      act(() => {
        window.dispatchEvent(
          new MouseEvent("pointermove", { clientX: 60, clientY: 30 }),
        );
        window.dispatchEvent(new MouseEvent("pointercancel"));
      });
      expect(onMoveTile).not.toHaveBeenCalled();
    } finally {
      act(() => root.unmount());
      host.remove();
    }
  });
});
