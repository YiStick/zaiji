// @vitest-environment jsdom
/** @file 验证桌崽 20fps 恒速帧率节流器与 PetScene 集成：跳帧降载同时按累计真实 dt 保持动画原速。 */
import { waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { petCharacters } from '../../src/features/desktop-pet/model/pet-catalog';
import {
  createPetFrameThrottle,
  MAX_PET_FRAME_DELTA_S,
  normalizeTargetFps,
  resolveThrottledFps,
} from '../../src/features/desktop-pet/renderer/pet-frame-throttle';
import { createPetScene } from '../../src/features/desktop-pet/renderer/pet-scene';
import { createPetTestModel } from './pet-scene-asset';

/** 隔离 WebGL 与模型加载，复用真实 Three.js 动画混合器验证恒速推进。 */
const gpu = vi.hoisted(() => ({
  load: vi.fn(),
  render: vi.fn(),
  sample: vi.fn(),
  dispose: vi.fn(),
  release: vi.fn(),
  ratio: vi.fn(),
  compile: vi.fn<() => Promise<unknown>>(async () => {}),
  projections: [] as number[][],
}));

vi.mock('../../src/features/desktop-pet/renderer/pet-alpha-hit', () => ({
  createPetAlphaHit: () => ({ request: vi.fn(), sample: gpu.sample, pending: () => false }),
}));
vi.mock('three', async (importOriginal) => {
  const actual = await importOriginal<typeof import('three')>();
  return {
    ...actual,
    WebGLRenderer: (await import('./pet-renderer-fixture')).mockRenderer(actual, gpu),
  };
});
vi.mock('three/addons/loaders/GLTFLoader.js', () => ({
  GLTFLoader: class {
    loadAsync = gpu.load;
  },
}));

describe('pet-frame-throttle 纯节流逻辑', () => {
  it('20fps 下正确跳过 60Hz 中间帧，并按累计真实 dt 推进 100% 原速动画', () => {
    const loopFpsHistory: number[] = [];
    const throttle = createPetFrameThrottle(60, (fps) => loopFpsHistory.push(fps));
    throttle.setTargetFps(20);
    expect(throttle.getTargetFps()).toBe(20);
    expect(loopFpsHistory).toEqual([20]);

    const frameDurationMs = 1000 / 60;
    const frameDeltaS = frameDurationMs / 1000;
    let renderedCount = 0;
    let accumulatedAnimTimeS = 0;
    for (let i = 0; i <= 60; i += 1) {
      const step = throttle.consume(i === 0 ? 0 : frameDeltaS, i * frameDurationMs);
      if (step !== null) {
        renderedCount += 1;
        accumulatedAnimTimeS += step;
      }
    }

    // 1 秒 60Hz 输入在 20fps 下渲染 21 帧（含 t=0 首帧），跳过约 67% 绘制帧，累计动画时间恒为 1.0s。
    expect(renderedCount).toBe(21);
    expect(accumulatedAnimTimeS).toBeCloseTo(1.0, 5);
  });

  it('单次累计 dt 受 0.1s 上限保护，并与功耗基础帧率取较小值及无损恢复', () => {
    const applied: number[] = [];
    const throttle = createPetFrameThrottle(60, (fps) => applied.push(fps));
    expect(normalizeTargetFps(20)).toBe(20);
    expect(normalizeTargetFps(0)).toBeNull();
    expect(normalizeTargetFps(-5)).toBeNull();
    expect(normalizeTargetFps(Number.NaN)).toBeNull();
    expect(resolveThrottledFps(60, 20)).toBe(20);
    expect(resolveThrottledFps(15, 20)).toBe(15);
    expect(resolveThrottledFps(60, null)).toBe(60);

    throttle.setTargetFps(20);
    throttle.syncBaseFps(15);
    throttle.syncBaseFps(60);
    expect(applied).toEqual([20, 15, 20]);

    expect(throttle.consume(0, 100)).toBe(0);
    expect(throttle.consume(0.016, 116)).toBeNull();
    expect(throttle.consume(0.016, 132)).toBeNull();

    // 中途解除限帧后，已跳帧的 0.032s 合并到下一帧一并推进，不丢动画时间。
    throttle.setTargetFps(null);
    expect(applied.at(-1)).toBe(60);
    expect(throttle.consume(0.016, 148)).toBeCloseTo(0.048, 5);

    // 切屏长间隔被限制在 MAX_PET_FRAME_DELTA_S 以内。
    expect(throttle.consume(2.5, 2648)).toBe(MAX_PET_FRAME_DELTA_S);
  });
});

describe('PetScene.setTargetFps 场景级 20fps 恒速节流集成', () => {
  let callbacks: Map<number, FrameRequestCallback>;
  let counter = 0;

  beforeEach(() => {
    vi.clearAllMocks();
    gpu.projections.length = 0;
    gpu.compile.mockImplementation(async () => {});
    gpu.render.mockImplementation(() => {});
    callbacks = new Map();
    counter = 0;
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      callbacks.set(++counter, cb);
      return counter;
    });
    vi.stubGlobal('cancelAnimationFrame', (id: number) => callbacks.delete(id));
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      },
    );
    vi.spyOn(window, 'matchMedia').mockImplementation(
      () =>
        ({
          matches: false,
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
        }) as unknown as MediaQueryList,
    );
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  /** 触发队列中下一帧 rAF 回调。@param time 单调毫秒时间戳。@returns 是否实际执行了回调。 */
  function stepFrame(time: number): boolean {
    const entry = callbacks.entries().next().value;
    if (!entry) return false;
    callbacks.delete(entry[0]);
    entry[1](time);
    return true;
  }

  it('设为 20fps 时跳过 50ms 内的中间绘制并按真实累计 dt 推进骨骼，传 null 后恢复满帧', async () => {
    const asset = createPetTestModel();
    gpu.load.mockResolvedValueOnce(asset);
    const canvas = document.createElement('canvas');
    const ready = vi.fn();
    const failed = vi.fn();
    const controller = createPetScene(canvas, ready, failed, petCharacters.ootengu, 'ultra');
    await vi.dynamicImportSettled();
    await waitFor(() => expect(canvas.dataset.petAction).toBeDefined());
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

    expect(stepFrame(40)).toBe(true);
    expect(ready).toHaveBeenCalledOnce();
    const rendersAfterFirst = gpu.render.mock.calls.length;
    const posAt40 = asset.scene.position.x;

    // 切入多开启动期 20fps 节流：t=56ms（距上次仅 16ms）被跳过且进入休眠，不增加 GPU 绘制。
    controller.setTargetFps?.(20);
    expect(stepFrame(56)).toBe(true);
    expect(gpu.render.mock.calls.length).toBe(rendersAfterFirst);
    expect(asset.scene.position.x).toBe(posAt40);

    // 休眠定时器唤醒 rAF 后，在 t=100ms（累计真实经过 60ms）正常绘制；轨道斜率为 1/0.2s = 5/s，0.06s 推进 0.30。
    vi.advanceTimersByTime(40);
    expect(stepFrame(100)).toBe(true);
    expect(gpu.render.mock.calls.length).toBeGreaterThan(rendersAfterFirst);
    expect(asset.scene.position.x).toBeCloseTo(posAt40 + 0.06 * 5, 4);

    // 恢复 null 后立刻允许原生 60fps（16.7ms 间隔）绘制。
    const rendersAt100 = gpu.render.mock.calls.length;
    controller.setTargetFps?.(null);
    expect(stepFrame(117)).toBe(true);
    expect(gpu.render.mock.calls.length).toBeGreaterThan(rendersAt100);
    expect(failed).not.toHaveBeenCalled();
    controller.dispose();
  });
});
