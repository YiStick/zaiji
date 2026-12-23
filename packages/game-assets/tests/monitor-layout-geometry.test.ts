/** @file 验证 MonitorLayoutCanvas 纯几何换算、工作区钳制、百分比内缩与单像素接缝折叠边界。 */
import { describe, expect, it } from "vitest";
import { resolveMonitorGeometry, resolveTileBoxes } from "../src/index.ts";

describe("@zaiji/game-assets monitor-layout-geometry 纯函数核验", () => {
  it("非法屏幕维度安全回退 1920×1080，越界工作区自动钳制并识别任务栏保留带", () => {
    const fallbackGeo = resolveMonitorGeometry(0, -100, {
      x: 3000,
      y: 0,
      width: 500,
      height: 500,
    });
    expect(fallbackGeo.aspectRatio).toBe("1920 / 1080");
    expect(fallbackGeo.hasReservedArea).toBe(false);

    const clampedGeo = resolveMonitorGeometry(1920, 1080, {
      x: Number.NaN,
      y: -20,
      width: 3000,
      height: 1040,
    });
    expect(clampedGeo.workArea).toEqual({
      x: 0,
      y: 0,
      width: 1920,
      height: 1040,
    });
    expect(clampedGeo.hasReservedArea).toBe(true);

    const leftTaskbar = resolveMonitorGeometry(1920, 1080, {
      x: 64,
      y: 0,
      width: 1856,
      height: 1080,
    });
    expect(leftTaskbar.hasReservedArea).toBe(true);
    expect(leftTaskbar.workAreaPct.left).toBe(3.3333);
    expect(leftTaskbar.workAreaPct.width).toBe(96.6667);
  });

  it("支持百分比内缩、单窗覆写、零宽安全兜底以及部分/完整接缝覆盖判定", () => {
    const work = { x: 0, y: 0, width: 1000, height: 500 };

    const spaced = resolveTileBoxes(
      [
        { id: "a", label: "左窗", xPct: 2, yPct: 4, wPct: 45, hPct: 44 },
        { id: "b", label: "右窗", xPct: 52, yPct: 4, wPct: 45, hPct: 44 },
      ],
      work,
    );
    expect(spaced[0].isFlush).toBe(false);
    expect(spaced[0].collapseRight).toBe(false);

    const pctInset = resolveTileBoxes(
      [
        {
          id: "p1",
          label: "内缩窗",
          xPct: 0,
          yPct: 0,
          wPct: 50,
          hPct: 100,
          insetBorders: { left: 10, right: 10, top: -5, bottom: 10 },
        },
        { id: "p2", label: "兜底窗" },
      ],
      work,
      { left: 5, top: 5, right: 5, bottom: 5 },
    );
    expect(pctInset[0].leftPct).toBe(1);
    expect(pctInset[0].widthPct).toBe(48);
    expect(pctInset[0].topPct).toBe(0);
    expect(pctInset[0].heightPct).toBe(98);
    expect(pctInset[1].widthPct).toBe(0);

    const partialGap = resolveTileBoxes(
      [
        { id: "top", label: "上宽窗", xPct: 0, yPct: 0, wPct: 100, hPct: 50 },
        { id: "bl", label: "左下", xPct: 0, yPct: 50, wPct: 40, hPct: 50 },
        { id: "br", label: "右下", xPct: 60, yPct: 50, wPct: 40, hPct: 50 },
      ],
      work,
    );
    expect(partialGap[0].collapseBottom).toBe(false);

    const shortEnd = resolveTileBoxes(
      [
        { id: "top", label: "上宽窗", xPct: 0, yPct: 0, wPct: 100, hPct: 50 },
        { id: "bl", label: "左下", xPct: 0, yPct: 50, wPct: 60, hPct: 50 },
      ],
      work,
    );
    expect(shortEnd[0].collapseBottom).toBe(false);

    const fullSplit = resolveTileBoxes(
      [
        { id: "top", label: "上宽窗", xPct: 0, yPct: 0, wPct: 100, hPct: 50 },
        { id: "bl", label: "左下", xPct: 0, yPct: 50, wPct: 50, hPct: 50 },
        { id: "br", label: "右下", xPct: 50, yPct: 50, wPct: 50, hPct: 50 },
      ],
      work,
    );
    expect(fullSplit[0].collapseBottom).toBe(true);
    expect(fullSplit[1].collapseRight).toBe(true);
  });
});
