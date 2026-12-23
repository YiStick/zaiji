/** @file 验证 @zaiji/stage3d/core 4 档旧值迁移、离屏/直出绘制表面、高刷休眠与空闲降帧。 */
import {
  OrthographicCamera,
  Scene,
  type Camera,
  type Object3D,
  type WebGLRenderer,
  type WebGLRenderTarget,
} from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_STAGE3D_QUALITY,
  STAGE3D_IDLE_DOWNCLOCK_MS,
  createStageFrameLoop,
  createStagePowerTracker,
  createStageRenderSurface,
  normalizeStage3DQuality,
  resolveEffectiveStageFps,
  resolveStage3DPixelRatio,
  resolveStageRenderResolution,
} from "../src/core/index.ts";

function createMockGpu(maxSamples = 4) {
  let current: WebGLRenderTarget | null = null;
  const targets: Array<WebGLRenderTarget | null> = [];
  const renderer = {
    autoClear: false,
    capabilities: {
      maxSamples,
      maxTextureSize: 8192,
      getMaxAnisotropy: () => 16,
    },
    getContext: () => ({ SAMPLES: 32937, getParameter: () => maxSamples }),
    getContextAttributes: () => ({ antialias: false }),
    clearDepth: vi.fn(),
    setPixelRatio: vi.fn(),
    setSize: vi.fn(),
    compileAsync: vi.fn(async () => {
      targets.push(current);
    }),
    getRenderTarget: () => current,
    setRenderTarget: (t: WebGLRenderTarget | null) => {
      current = t;
    },
    render: vi.fn<(s: Object3D, c: Camera) => void>(() => {
      targets.push(current);
    }),
  };
  return { renderer, targets, typed: renderer as unknown as WebGLRenderer };
}

describe("@zaiji/stage3d/core 4 档预算、绘制表面与节能循环核验", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("4 档无损兼容旧 3 档存档（low→eco, medium→balanced）并精确计算双模式像素比", () => {
    expect(DEFAULT_STAGE3D_QUALITY).toBe("balanced");
    expect(normalizeStage3DQuality("low")).toBe("eco");
    expect(normalizeStage3DQuality("medium")).toBe("balanced");
    expect(normalizeStage3DQuality("high")).toBe("high");
    expect(normalizeStage3DQuality("ultra")).toBe("ultra");
    expect(normalizeStage3DQuality("invalid")).toBe("balanced");

    expect(resolveStage3DPixelRatio(528, 323, 1.5, "eco", "desktop")).toBe(1);
    expect(resolveStage3DPixelRatio(528, 323, 1.5, "balanced", "desktop")).toBe(
      1.5,
    );
    expect(resolveStage3DPixelRatio(528, 323, 1.5, "high", "desktop")).toBe(
      2.25,
    );
    expect(
      resolveStageRenderResolution(1.5, 528, 323, 8192, "ultra", "desktop")
        .pixelRatio,
    ).toBe(3);
    expect(
      resolveStageRenderResolution(Number.NaN, 0, 0, 8192, "balanced")
        .pixelRatio,
    ).toBe(1);
  });

  it("离屏表面支持按需单次 Blit、stage 双清深度、eco 零离屏直出与热切释放", async () => {
    const gpu = createMockGpu(4);
    const surface = createStageRenderSurface(gpu.typed, "balanced", "desktop");
    expect(surface.quality).toBe("balanced");
    expect(surface.samples).toBe(2);
    surface.resize(528, 323, 1.5);
    expect(surface.direct).toBe(false);

    const model = new Scene();
    const bg = new Scene();
    const cam = new OrthographicCamera();
    await surface.prepare(model, cam);
    expect(gpu.targets[0]).not.toBeNull();
    expect(gpu.targets[1]).toBeNull();

    gpu.targets.length = 0;
    surface.resize(528, 323, Number.NaN);
    surface.model(model, cam, true);
    surface.model(model, cam, false);
    surface.stage(model, cam, bg);
    surface.effects(() => gpu.renderer.render(bg, cam));
    expect(gpu.targets[gpu.targets.length - 1]).toBeNull();

    gpu.targets.length = 0;
    const ecoState = surface.setQuality("eco");
    expect(ecoState.samples).toBe(0);
    expect(surface.direct).toBe(true);
    await surface.prepare(model, cam);
    expect(gpu.targets).toEqual([null]);
    surface.model(model, cam, true);
    surface.effects(() => gpu.renderer.render(bg, cam));
    expect(gpu.targets).toEqual([null, null, null]);

    expect(surface.setQuality("high").samples).toBe(4);
    expect(surface.setQuality("ultra").samples).toBe(4);
    surface.dispose();
  });

  it("高刷屏休眠唤醒、短剩余直入 rAF、隐藏停帧与 15 秒空闲降帧完整生效", () => {
    vi.useFakeTimers();
    const queue = new Map<number, FrameRequestCallback>();
    let seq = 0;
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
      queue.set(++seq, cb);
      return seq;
    });
    vi.spyOn(window, "cancelAnimationFrame").mockImplementation((id) =>
      queue.delete(id),
    );

    const draw = vi.fn();
    let hidden = false;
    vi.spyOn(document, "hidden", "get").mockImplementation(() => hidden);
    const loop = createStageFrameLoop(draw, () => true, undefined, 20);
    const step = (ms: number) => {
      const entry = queue.entries().next().value;
      if (!entry) return;
      queue.delete(entry[0]);
      entry[1](ms);
    };
    step(100);
    step(104);
    expect(draw).toHaveBeenCalledTimes(1);
    expect(queue.size).toBe(0);
    loop.invalidate();
    expect(queue.size).toBe(1);
    step(108);
    expect(queue.size).toBe(0);
    vi.advanceTimersByTime(40);
    expect(queue.size).toBe(1);
    step(140);
    expect(queue.size).toBe(1);
    loop.setFps(Number.NaN);
    hidden = true;
    document.dispatchEvent(new Event("visibilitychange"));
    expect(queue.size).toBe(0);
    hidden = false;
    document.dispatchEvent(new Event("visibilitychange"));
    loop.dispose();
    loop.invalidate();

    expect(
      resolveEffectiveStageFps("eco", 20_000, 1_000, "idle", "desktop"),
    ).toBe(12);
    expect(
      resolveEffectiveStageFps("balanced", 20_000, 1_000, "book", "desktop"),
    ).toBe(30);
    const setFps = vi.fn();
    const tracker = createStagePowerTracker("balanced", "stage");
    tracker.sync("balanced", 1_000, "idle", setFps);
    tracker.sync("balanced", 1_000 + STAGE3D_IDLE_DOWNCLOCK_MS, "idle", setFps);
    expect(setFps).toHaveBeenLastCalledWith(15);
    tracker.markActive("balanced", setFps);
    expect(setFps).toHaveBeenLastCalledWith(30);
    tracker.markActive("balanced", setFps);
  });
});
