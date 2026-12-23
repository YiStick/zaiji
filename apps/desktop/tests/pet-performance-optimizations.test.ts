// @vitest-environment jsdom
/** @file 验证桌崽 P0+P1 性能优化：单 Pass 提交、eco 零离屏直出、高刷屏休眠、空闲降帧、静置退避与全屏休眠。 */
import {
  STAGE3D_IDLE_DOWNCLOCK_MS,
  createStageFrameLoop,
  createStagePowerTracker,
  createStageRenderSurface,
  resolveEffectiveStageFps,
} from '@zaiji/stage3d/core';
import {
  OrthographicCamera,
  Scene,
  type Camera,
  type Object3D,
  type WebGLRenderer,
  type WebGLRenderTarget,
} from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPetAlphaHit } from '../src/features/desktop-pet/renderer/pet-alpha-hit';
import type { PetScene } from '../src/features/desktop-pet/renderer/pet-scene';
import { startPetPassthrough } from '../src/features/desktop-pet/services/pet-passthrough';

const native = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: native.invoke }));

function createMockGpu(maxSamples = 4) {
  let current: WebGLRenderTarget | null = null;
  const targets: Array<WebGLRenderTarget | null> = [];
  const renderer = {
    autoClear: false,
    capabilities: { maxSamples, maxTextureSize: 8192, getMaxAnisotropy: () => 16 },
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

describe('桌崽 P0+P1 性能优化回归核验', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    native.invoke.mockReset();
  });

  it('无命中请求时合并为单次 Blit，eco 档切入零离屏直出模式，pending 精确反映待测态', async () => {
    const gpu = createMockGpu(4);
    const surface = createStageRenderSurface(gpu.typed, 'balanced', 'desktop');
    surface.resize(528, 323, 1.5);
    expect(surface.direct).toBe(false);

    const model = new Scene();
    const effects = new Scene();
    const camera = new OrthographicCamera();
    surface.model(model, camera, false);
    surface.effects(() => gpu.renderer.render(effects, camera));
    const target = gpu.targets[0];
    expect(target).not.toBeNull();
    expect(gpu.targets).toEqual([target, target, null]);

    gpu.targets.length = 0;
    surface.setQuality('eco');
    expect(surface.direct).toBe(true);
    await surface.prepare(model, camera);
    expect(gpu.targets).toEqual([null]);

    gpu.targets.length = 0;
    surface.model(model, camera, true);
    surface.effects(() => gpu.renderer.render(effects, camera));
    expect(gpu.targets).toEqual([null, null]);
    surface.dispose();

    const canvas = document.createElement('canvas');
    Object.defineProperties(canvas, { clientWidth: { value: 100 }, clientHeight: { value: 100 } });
    const hitGl = {
      getContext: () => ({
        drawingBufferWidth: 100,
        drawingBufferHeight: 100,
        RGBA: 6408,
        UNSIGNED_BYTE: 5121,
        readPixels: vi.fn(),
      }),
    } as unknown as WebGLRenderer;
    const hit = createPetAlphaHit(canvas, hitGl);
    expect(hit.pending()).toBe(false);
    hit.request(10, 10, vi.fn());
    expect(hit.pending()).toBe(true);
    expect(hit.sample()).toBe(false);
    expect(hit.pending()).toBe(false);
  });

  it('高刷屏限帧进入 setTimeout 休眠避免空转 rAF，外部 invalidate 可立即唤醒', () => {
    vi.useFakeTimers();
    const queue = new Map<number, FrameRequestCallback>();
    let seq = 0;
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      queue.set(++seq, cb);
      return seq;
    });
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((id) => queue.delete(id));

    const draw = vi.fn();
    const loop = createStageFrameLoop(
      draw,
      () => true,
      () => false,
      20,
    );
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
    vi.advanceTimersByTime(35);
    expect(queue.size).toBe(1);
    step(108);
    expect(queue.size).toBe(0);
    loop.invalidate();
    expect(queue.size).toBe(1);
    loop.dispose();
  });

  it('15 秒无互动自动降帧（30→15 / 20→12），蝶舞保持全速，markActive 立即唤醒', () => {
    expect(resolveEffectiveStageFps('balanced', 5_000, 1_000, 'idle', 'desktop')).toBe(30);
    expect(
      resolveEffectiveStageFps(
        'balanced',
        1_000 + STAGE3D_IDLE_DOWNCLOCK_MS,
        1_000,
        'idle',
        'desktop',
      ),
    ).toBe(15);
    expect(resolveEffectiveStageFps('eco', 20_000, 1_000, 'idle', 'desktop')).toBe(12);
    expect(resolveEffectiveStageFps('balanced', 20_000, 1_000, 'book', 'desktop')).toBe(30);
    const setFps = vi.fn();
    const tracker = createStagePowerTracker('balanced', 'desktop');
    tracker.sync('balanced', 1_000, 'idle', setFps);
    tracker.sync('balanced', 1_000 + STAGE3D_IDLE_DOWNCLOCK_MS, 'idle', setFps);
    expect(setFps).toHaveBeenLastCalledWith(15);
    tracker.markActive('balanced', setFps);
    expect(setFps).toHaveBeenLastCalledWith(30);
  });

  it('窗内静置 3 轮退避至 160ms，全屏/锁屏态暂停命中并回调休眠', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('__TAURI_INTERNALS__', {});
    let pointer = { x: 20, y: 20, pressed: false, fullscreen: false };
    native.invoke.mockImplementation(async (cmd: string) =>
      cmd === 'get_pet_pointer' ? pointer : undefined,
    );
    const canvas = document.createElement('canvas');
    canvas.getBoundingClientRect = () => ({ left: 0, top: 0, right: 100, bottom: 100 }) as DOMRect;
    const hitTest = vi.fn((_x: number, _y: number, cb: (hit: boolean) => void) => cb(false));
    const onFullscreen = vi.fn();
    const stop = startPetPassthrough(
      canvas,
      { hitTest } as unknown as PetScene,
      vi.fn(),
      onFullscreen,
    );
    await vi.advanceTimersByTimeAsync(1);
    for (let i = 0; i < 3; i += 1) await vi.advanceTimersByTimeAsync(40);
    expect(hitTest).toHaveBeenCalledTimes(4);
    await vi.advanceTimersByTimeAsync(100);
    expect(hitTest).toHaveBeenCalledTimes(4);
    await vi.advanceTimersByTimeAsync(65);
    expect(hitTest).toHaveBeenCalledTimes(5);

    pointer = { x: 20, y: 20, pressed: false, fullscreen: true };
    await vi.advanceTimersByTimeAsync(165);
    expect(onFullscreen).toHaveBeenLastCalledWith(true);
    const hits = hitTest.mock.calls.length;
    await vi.advanceTimersByTimeAsync(400);
    expect(hitTest).toHaveBeenCalledTimes(hits);

    pointer = { x: 25, y: 25, pressed: false, fullscreen: false };
    await vi.advanceTimersByTimeAsync(120);
    expect(onFullscreen).toHaveBeenLastCalledWith(false);
    stop();
  });
});
