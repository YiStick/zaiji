/** @file 批次 2 @zaiji/game-assets 回归单测：多点触控 pointerId 隔离、窗口失焦/禁用取消拖拽与悬空链接容错。 */
import {
  mkdtempSync,
  mkdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { act, type PointerEvent as ReactPointerEvent } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useMonitorTileInteraction } from "../src/components/use-monitor-tile-interaction.ts";
import { listAssetFamilies } from "../src/vite/assets-root.ts";

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("@zaiji/game-assets 批次 2 拖拽状态机与资产目录安全回归", () => {
  it("useMonitorTileInteraction 隔离异源 pointerId，并在窗口 blur 或切换 disabled 时立即取消活跃手势", () => {
    const workDiv = document.createElement("div");
    workDiv.getBoundingClientRect = () =>
      ({
        left: 0,
        top: 0,
        width: 960,
        height: 540,
        right: 960,
        bottom: 540,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      }) as DOMRect;
    const workRef = { current: workDiv };
    const tile = {
      id: "w1",
      label: "一窗",
      x: 100,
      y: 100,
      width: 480,
      height: 270,
    };
    const onMoveTile = vi.fn();
    let latest!: ReturnType<typeof useMonitorTileInteraction>;

    function Probe(props: { readonly disabled: boolean }) {
      latest = useMonitorTileInteraction({
        workRef,
        workArea: { x: 0, y: 0, width: 1920, height: 1080 },
        tiles: [tile],
        disabled: props.disabled,
        minTileWidth: 200,
        minTileHeight: 120,
        onMoveTile,
      });
      return null;
    }

    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);

    const makePointerEvent = (
      pointerId: number,
      clientX: number,
      clientY: number,
    ) =>
      ({
        button: 0,
        pointerType: "mouse",
        pointerId,
        clientX,
        clientY,
        preventDefault: vi.fn(),
        stopPropagation: vi.fn(),
        currentTarget: { setPointerCapture: vi.fn() },
      }) as unknown as ReactPointerEvent<HTMLElement>;

    try {
      act(() => root.render(<Probe disabled={false} />));

      act(() => {
        latest.startGesture(makePointerEvent(11, 50, 50), tile, "move");
      });
      expect(latest.gesture?.pointerId).toBe(11);

      // 异源 pointerId=99 的移动和抬起不得干扰当前 pointerId=11 的手势
      act(() => {
        latest.moveGesture(makePointerEvent(99, 200, 200));
        latest.endGesture(makePointerEvent(99, 200, 200));
        window.dispatchEvent(
          new PointerEvent("pointermove", {
            pointerId: 99,
            clientX: 200,
            clientY: 200,
          }),
        );
        window.dispatchEvent(
          new PointerEvent("pointerup", {
            pointerId: 99,
            clientX: 200,
            clientY: 200,
          }),
        );
        window.dispatchEvent(
          new PointerEvent("pointercancel", { pointerId: 99 }),
        );
      });
      expect(latest.gesture?.id).toBe("w1");

      // Alt+Tab 触发 window blur 时自动取消手势且不提交移动回调
      act(() => {
        window.dispatchEvent(new Event("blur"));
      });
      expect(latest.gesture).toBeNull();
      expect(onMoveTile).not.toHaveBeenCalled();

      // 拖拽中途外部变为 disabled=true 时立即取消手势
      act(() => {
        latest.startGesture(makePointerEvent(12, 60, 60), tile, "move");
      });
      expect(latest.gesture?.pointerId).toBe(12);
      act(() => root.render(<Probe disabled={true} />));
      expect(latest.gesture).toBeNull();
    } finally {
      act(() => root.unmount());
      host.remove();
    }
  });

  it("listAssetFamilies 基于 Dirent 枚举实体子目录，跳过普通文件与悬空符号链接而不抛 ENOENT", () => {
    const dir = mkdtempSync(join(tmpdir(), "zaiji-assets-root-"));
    tempDirs.push(dir);
    mkdirSync(join(dir, "souls"));
    mkdirSync(join(dir, "heroes"));
    mkdirSync(join(dir, ".hidden"));
    writeFileSync(join(dir, "readme.txt"), "ok");
    try {
      symlinkSync(join(dir, "non-existent-target"), join(dir, "dangling-link"));
    } catch {
      // Windows 无开发者模式或非提权符号链接受限时跳过软链创建，保留目录与隐藏项断言。
    }
    expect(listAssetFamilies(dir)).toEqual(["heroes", "souls"]);
  });
});
