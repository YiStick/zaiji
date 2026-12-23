/** @file 验证交互版 MonitorLayoutCanvas 的拖拽排布、右下角 ⤡ 缩放、图三快捷版式胶囊与任务栏安全避让区。 */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { MonitorLayoutCanvas } from "../src/index.ts";

describe("@zaiji/game-assets MonitorLayoutCanvas 完整交互搬运核验", () => {
  it("渲染选中窗口摘要、快捷版式胶囊、任务栏避让标注，并支持拖拽排布与 ⤡ 实时缩放", () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    const onSelectTile = vi.fn();
    const onMoveTile = vi.fn();
    const onResizeTile = vi.fn();
    const onSelectPreset = vi.fn();

    try {
      act(() => {
        root.render(
          <MonitorLayoutCanvas
            monitorName="显示器 #1"
            resolutionText="2560×1440 · 可用工作区 2560×1392"
            screenWidth={2560}
            screenHeight={1440}
            workArea={{ x: 0, y: 0, width: 2560, height: 1392 }}
            activeTileId="w1"
            showSelectedInfo
            showBezel
            layoutPresets={[
              { id: "grid2x2", label: "2×2" },
              { id: "leftMain", label: "左主右二" },
              { id: "triple", label: "三联" },
            ]}
            activePresetId="grid2x2"
            onSelectPreset={onSelectPreset}
            onSelectTile={onSelectTile}
            onMoveTile={onMoveTile}
            onResizeTile={onResizeTile}
            tiles={[
              {
                id: "w1",
                label: "#1 主号",
                x: 0,
                y: 0,
                width: 1280,
                height: 696,
                clientWidth: 1280,
                clientHeight: 696,
              },
              {
                id: "w2",
                label: "#2 副号",
                x: 1280,
                y: 0,
                width: 1280,
                height: 696,
                clientWidth: 1280,
                clientHeight: 696,
              },
            ]}
          />,
        );
      });

      expect(host.textContent).toContain("Windows 任务栏安全避让区（48px）");
      expect(host.textContent).toContain("X:0 Y:0 · 1280×696");
      expect(host.querySelector('[data-monitor-bezel="true"]')).not.toBeNull();
      expect(host.querySelector('[data-monitor-stand="true"]')).not.toBeNull();

      const leftMainBtn = host.querySelector(
        '[data-mon-layout="leftMain"]',
      ) as HTMLButtonElement;
      act(() => leftMainBtn.click());
      expect(onSelectPreset).toHaveBeenCalledWith("leftMain");

      const workArea = host.querySelector('[data-monitor-work-area="true"]')!;
      vi.spyOn(workArea, "getBoundingClientRect").mockReturnValue({
        left: 0,
        top: 0,
        width: 640,
        height: 348,
        right: 640,
        bottom: 348,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      });

      const tile1 = host.querySelector('[data-tile-id="w1"]') as HTMLElement;
      Object.defineProperty(tile1, "setPointerCapture", { value: vi.fn() });
      act(() => {
        tile1.dispatchEvent(
          new MouseEvent("pointerdown", {
            bubbles: true,
            clientX: 20,
            clientY: 20,
          }),
        );
      });
      act(() => {
        tile1.dispatchEvent(
          new MouseEvent("pointermove", {
            bubbles: true,
            clientX: 70,
            clientY: 45,
          }),
        );
      });
      act(() => {
        tile1.dispatchEvent(
          new MouseEvent("pointerup", {
            bubbles: true,
            clientX: 70,
            clientY: 45,
          }),
        );
      });
      expect(onMoveTile).toHaveBeenCalledWith("w1", 200, 100);

      const handle = host.querySelector(
        '[data-mon-resize="w1"]',
      ) as HTMLElement;
      Object.defineProperty(handle, "setPointerCapture", { value: vi.fn() });
      act(() => {
        handle.dispatchEvent(
          new MouseEvent("pointerdown", {
            bubbles: true,
            clientX: 320,
            clientY: 174,
          }),
        );
      });
      act(() => {
        handle.dispatchEvent(
          new MouseEvent("pointermove", {
            bubbles: true,
            clientX: 370,
            clientY: 199,
          }),
        );
      });
      act(() => {
        handle.dispatchEvent(
          new MouseEvent("pointerup", {
            bubbles: true,
            clientX: 370,
            clientY: 199,
          }),
        );
      });
      expect(onResizeTile).toHaveBeenCalledWith("w1", 1480, 796);
    } finally {
      act(() => root.unmount());
      host.remove();
    }
  });
});
