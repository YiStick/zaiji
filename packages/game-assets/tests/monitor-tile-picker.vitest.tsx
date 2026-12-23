/** @file 验证 @zaiji/game-assets 的 promoteActiveTile 置顶排层与 MonitorTilePicker 兜底前置交互。 */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { MonitorLayoutCanvas, promoteActiveTile } from "../src/index.ts";

describe("@zaiji/game-assets promoteActiveTile 与 MonitorTilePicker", () => {
  it("将活跃窗口排至渲染列表末尾且保持其余窗口相对顺序", () => {
    expect(
      promoteActiveTile([{ id: "a" }, { id: "b" }, { id: "c" }], "a").map(
        (item) => item.id,
      ),
    ).toEqual(["b", "c", "a"]);
    expect(
      promoteActiveTile([{ id: "a" }, { id: "b" }], null).map(
        (item) => item.id,
      ),
    ).toEqual(["a", "b"]);
  });

  it("开启 showTilePicker 时可兜底选中并前置被完全遮挡的底层窗口", () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    const onSelect = vi.fn();

    act(() => {
      root.render(
        <MonitorLayoutCanvas
          monitorName="主显示器"
          resolutionText="1920×1080"
          activeTileId="bottom"
          showTilePicker
          guideColumns={3}
          onSelectTile={onSelect}
          tiles={[
            {
              id: "bottom",
              label: "底层窗",
              xPct: 10,
              yPct: 10,
              wPct: 40,
              hPct: 40,
            },
            {
              id: "top",
              label: "上层窗",
              xPct: 10,
              yPct: 10,
              wPct: 40,
              hPct: 40,
            },
          ]}
        />,
      );
    });

    expect(host.querySelectorAll("[data-monitor-guide-col]")).toHaveLength(2);
    const status = host.querySelector('[role="status"]');
    expect(status?.textContent).toContain("底层窗");
    const picker = host.querySelector(
      '[role="group"][aria-label="选择前置窗口"]',
    )!;
    const buttons = Array.from(picker.querySelectorAll("button"));
    expect(buttons.map((btn) => btn.textContent)).toEqual(["底层窗", "上层窗"]);
    expect(buttons[0].getAttribute("aria-pressed")).toBe("true");

    act(() => {
      buttons[1].click();
    });
    expect(onSelect).toHaveBeenCalledWith("top");

    act(() => root.unmount());
    host.remove();
  });
});
