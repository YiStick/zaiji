/** @file 验证 MonitorLayoutCanvas 真实屏幕比例、任务栏保留带、DWM 内缩可见内容区与 6 窗零间隙贴合渲染。 */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { MonitorLayoutCanvas, type WindowTileRect } from "../src/index.ts";

/** 构建 1920×1040 工作区下带 Windows DWM 7px 不可见阴影边框的 3×2 六窗物理矩形。 */
function buildSixWindowDwmTiles(): WindowTileRect[] {
  const cols = [-7, 633, 1273];
  const rows = [0, 520];
  const tiles: WindowTileRect[] = [];
  let idx = 1;
  for (const y of rows) {
    for (const x of cols) {
      tiles.push({
        id: `w${idx}`,
        label: `窗口 ${idx}`,
        x,
        y,
        width: 654,
        height: 527,
      });
      idx += 1;
    }
  }
  return tiles;
}

describe("@zaiji/game-assets MonitorLayoutCanvas 渲染与交互", () => {
  it("按真实屏幕尺寸动态计算 aspectRatio，兼容 className 与旧百分比瓦片", () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);

    act(() => {
      root.render(
        <div>
          <MonitorLayoutCanvas
            monitorName="默认屏"
            resolutionText="1920×1080"
            tiles={[
              { id: "a", label: "左窗", xPct: 2, yPct: 4, wPct: 45, hPct: 44 },
            ]}
          />
          <MonitorLayoutCanvas
            monitorName="带鱼屏"
            resolutionText="2560×1080"
            screenWidth={2560}
            screenHeight={1080}
            className="custom-monitor-card"
            tiles={[]}
          />
          <MonitorLayoutCanvas
            monitorName="竖屏"
            resolutionText="1080×1920"
            screenWidth={1080}
            screenHeight={1920}
            tiles={[]}
          />
        </div>,
      );
    });

    const stages = host.querySelectorAll<HTMLDivElement>(
      '[data-monitor-stage="true"]',
    );
    expect(stages).toHaveLength(3);
    expect(stages[0].dataset.aspectRatio).toBe("1920 / 1080");
    expect(stages[0].dataset.hasReserved).toBe("false");
    expect(stages[1].dataset.aspectRatio).toBe("2560 / 1080");
    expect(stages[2].dataset.aspectRatio).toBe("1080 / 1920");
    expect(host.querySelector(".custom-monitor-card")).not.toBeNull();

    const legacyTile = host.querySelector<HTMLButtonElement>(
      'button[data-tile-id="a"]',
    )!;
    expect(legacyTile.style.boxSizing).toBe("border-box");
    expect(legacyTile.style.borderRadius).toBe("2px");
    expect(legacyTile.dataset.flush).toBe("false");

    act(() => root.unmount());
    host.remove();
  });

  it("渲染任务栏保留带、剥离 DWM 不可见边框并以 border-box 单像素贴合 6 窗", () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    const onSelect = vi.fn();

    act(() => {
      root.render(
        <MonitorLayoutCanvas
          monitorName="主显示器"
          resolutionText="1920×1080 (工作区 1920×1040)"
          screenWidth={1920}
          screenHeight={1080}
          workArea={{ x: 0, y: 0, width: 1920, height: 1040 }}
          insetBorders={{ left: 7, top: 0, right: 7, bottom: 7 }}
          gap={0}
          activeTileId="w2"
          onSelectTile={onSelect}
          tiles={buildSixWindowDwmTiles()}
        />,
      );
    });

    const reserved = host.querySelector('[data-monitor-reserved="true"]');
    expect(reserved?.getAttribute("aria-label")).toBe("任务栏与系统保留区");
    const workAreaEl = host.querySelector<HTMLDivElement>(
      '[data-monitor-work-area="true"]',
    )!;
    expect(workAreaEl.style.height).toBe("96.2963%");

    const tile = (id: string) =>
      host.querySelector<HTMLButtonElement>(`button[data-tile-id="${id}"]`)!;

    expect(tile("w1").style.boxSizing).toBe("border-box");
    expect(tile("w1").style.left).toBe("0%");
    expect(tile("w1").style.top).toBe("0%");
    expect(tile("w1").style.width).toBe("33.3333%");
    expect(tile("w1").style.height).toBe("50%");
    expect(tile("w1").style.borderRadius).toBe("0px");
    expect(tile("w1").style.borderRightWidth).toBe("0px");
    expect(tile("w1").style.borderBottomWidth).toBe("0px");

    expect(tile("w2").style.left).toBe("33.3333%");
    expect(tile("w2").dataset.active).toBe("true");
    expect(tile("w2").style.zIndex).toBe("2");
    const renderedIds = Array.from(
      workAreaEl.querySelectorAll<HTMLButtonElement>("button[data-tile-id]"),
    ).map((el) => el.dataset.tileId);
    expect(renderedIds[renderedIds.length - 1]).toBe("w2");
    expect(tile("w3").style.borderRightWidth).toBe("1px");
    expect(tile("w3").style.borderBottomWidth).toBe("0px");
    expect(tile("w4").style.top).toBe("50%");
    expect(tile("w4").style.borderRightWidth).toBe("0px");
    expect(tile("w4").style.borderBottomWidth).toBe("1px");
    expect(tile("w6").style.borderRightWidth).toBe("1px");
    expect(tile("w6").style.borderBottomWidth).toBe("1px");

    act(() => {
      tile("w5").click();
    });
    expect(onSelect).toHaveBeenCalledWith("w5");

    act(() => root.unmount());
    host.remove();
  });
});
