/** @file 验证 MonitorLayoutCanvas 边缘/邻窗四向吸附、固定宽高比缩放与手势叠加纯逻辑。 */
import { describe, expect, it, vi } from "vitest";
import { applyLiveGesture } from "../src/components/MonitorActualOutlines.tsx";
import { advanceTileGesture } from "../src/components/monitor-tile-gesture.ts";
import {
  clampResizedDimensions,
  defaultSnapMove,
  sharedHorizontalBorder,
  sharedVerticalBorder,
  type LiveTileGesture,
} from "../src/components/monitor-tile-snap.ts";

describe("@zaiji/game-assets MonitorLayoutCanvas 吸附与手势纯逻辑", () => {
  it("defaultSnapMove 与 clampResizedDimensions 覆盖四向吸附与宽高比锁定", () => {
    const workArea = { x: 0, y: 0, width: 1920, height: 1040 };
    const tiles = [
      { id: "a", label: "A", x: 100, y: 100, width: 400, height: 240 },
      { id: "b", label: "B", x: 520, y: 400, width: 400, height: 240 },
      { id: "c", label: "C" },
    ];
    // 贴近左上角、右下角及邻窗四向边缘时分别吸附。
    const originSnap = defaultSnapMove(tiles[0]!, 10, 10, workArea, tiles);
    expect([originSnap.x + 0, originSnap.y + 0]).toEqual([0, 0]);
    expect(defaultSnapMove(tiles[0]!, 1510, 795, workArea, tiles)).toEqual({
      x: 1520,
      y: 800,
    });
    expect(defaultSnapMove(tiles[0]!, 915, 635, workArea, tiles)).toEqual({
      x: 920,
      y: 640,
    });
    expect(defaultSnapMove(tiles[0]!, 125, 165, workArea, tiles)).toEqual({
      x: 120,
      y: 160,
    });
    // 锁定 16:9 缩放与贴近工作区右/下边缘吸附。
    const locked = clampResizedDimensions({
      tile: {
        id: "a",
        label: "A",
        x: 0,
        y: 0,
        width: 816,
        height: 489,
        clientWidth: 800,
        clientHeight: 450,
      },
      originX: 0,
      originY: 0,
      originW: 816,
      originH: 489,
      dx: 160,
      dy: 20,
      workArea,
      minTileWidth: 320,
      minTileHeight: 200,
      resizeAspectRatio: 16 / 9,
    });
    expect(locked).toEqual({ width: 976, height: 579 });
    const snappedEdge = clampResizedDimensions({
      tile: tiles[0]!,
      originX: 1200,
      originY: 600,
      originW: 400,
      originH: 240,
      dx: 310,
      dy: 190,
      workArea,
      minTileWidth: 320,
      minTileHeight: 200,
    });
    expect(snappedEdge).toEqual({ width: 720, height: 440 });
    // 验证左右 2 层全叠与上下 1 层透明细边框契约，及带透明边框的邻窗四向吸附。
    expect(sharedHorizontalBorder(2, 2, 0)).toBe(4);
    expect(sharedVerticalBorder(2, 2, 0)).toBe(2);
    expect(sharedVerticalBorder(2, 1, 0)).toBe(1);
    expect(sharedVerticalBorder(0, 2, 0)).toBe(0);
    expect(sharedVerticalBorder(2, 2, 8)).toBe(0);
    const borderSnap = defaultSnapMove(
      { id: "m", label: "M", x: 0, y: 0, width: 644, height: 400 },
      642,
      396,
      workArea,
      [{ id: "ref", label: "R", x: -2, y: 0, width: 644, height: 400 }],
      { left: 2, top: 2, right: 2, bottom: 2 },
    );
    expect(borderSnap).toEqual({ x: 638, y: 398 });
  });

  it("advanceTileGesture 与 applyLiveGesture 覆盖缺失瓦片、自定义 snapMove 与客户区同步", () => {
    const baseGesture: LiveTileGesture = {
      id: "w1",
      mode: "move",
      x: 0,
      y: 0,
      width: 816,
      height: 489,
      pointerId: 1,
      startX: 10,
      startY: 10,
      originX: 0,
      originY: 0,
      originW: 816,
      originH: 489,
      moved: false,
    };
    const workArea = { x: 0, y: 0, width: 1920, height: 1040 };
    expect(
      advanceTileGesture({
        current: { ...baseGesture, id: "missing" },
        clientX: 30,
        clientY: 30,
        rect: { width: 480, height: 260 },
        workArea,
        tiles: [],
        minTileWidth: 320,
        minTileHeight: 200,
      }),
    ).toBeNull();
    const customSnap = vi.fn(() => ({ x: 120, y: 80 }));
    const moved = advanceTileGesture({
      current: baseGesture,
      clientX: 40,
      clientY: 20,
      rect: { width: 480, height: 260 },
      workArea,
      tiles: [{ id: "w1", label: "主号", x: 0, y: 0, width: 816, height: 489 }],
      minTileWidth: 320,
      minTileHeight: 200,
      snapMove: customSnap,
    });
    expect(customSnap).toHaveBeenCalledTimes(1);
    expect(moved?.x).toBe(120);
    expect(applyLiveGesture([], null)).toEqual([]);
    const applied = applyLiveGesture(
      [
        {
          id: "w1",
          label: "主号",
          x: 0,
          y: 0,
          width: 816,
          height: 489,
          clientWidth: 800,
          clientHeight: 450,
        },
        { id: "w2", label: "副号", x: 900, y: 0, width: 800, height: 450 },
      ],
      { ...baseGesture, x: 50, y: 60, width: 1016, height: 601 },
    );
    expect(applied[0]?.clientWidth).toBe(1000);
    expect(applied[1]?.x).toBe(900);
  });
});
