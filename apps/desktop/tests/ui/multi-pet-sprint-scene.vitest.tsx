// @vitest-environment jsdom
/** @file 补齐 pet-scene.ts 绘制异常、减少动态切换、点击命中、缺失动作与预热中途卸载分支。 */
import { waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { petCharacters } from '../../src/features/desktop-pet/model/pet-catalog';
import { createPetScene } from '../../src/features/desktop-pet/renderer/pet-scene';
import { createPetTestModel } from './pet-scene-asset';

/** 隔离 WebGL 与模型加载，精准控制预热时机、绘制报错和命中采样回调。 */
const gpu = vi.hoisted(() => ({
  load: vi.fn(),
  render: vi.fn(),
  sample: vi.fn(),
  request: vi.fn(),
  dispose: vi.fn(),
  release: vi.fn(),
  ratio: vi.fn(),
  compile: vi.fn<() => Promise<unknown>>(async () => {}),
  projections: [] as number[][],
}));
vi.mock('../../src/features/desktop-pet/renderer/pet-alpha-hit', () => ({
  createPetAlphaHit: () => ({ request: gpu.request, sample: gpu.sample }),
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

describe('pet-scene.ts 剩余异常与交互分支覆盖', () => {
  let callbacks: Map<number, FrameRequestCallback>;
  let counter = 0;
  let motionChange: (() => void) | undefined;
  let reducedMotion = false;

  beforeEach(() => {
    vi.clearAllMocks();
    gpu.projections.length = 0;
    gpu.compile.mockImplementation(async () => {});
    gpu.render.mockImplementation(() => {});
    callbacks = new Map();
    counter = 0;
    reducedMotion = false;
    motionChange = undefined;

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
    vi.stubGlobal('matchMedia', () => ({
      get matches() {
        return reducedMotion;
      },
      addEventListener: (_event: string, listener: () => void) => {
        motionChange = listener;
      },
      removeEventListener: vi.fn(),
    }));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  /** 推进一帧动画队列。@param time 帧时间戳。@returns 无返回值。 */
  function stepFrame(time: number): void {
    const pending = [...callbacks.values()];
    callbacks.clear();
    for (const cb of pending) cb(time);
  }

  it('覆盖 hitTest、缺失入场/切换动作报错、减少动态恢复及渲染异常上报', async () => {
    gpu.load.mockResolvedValueOnce(createPetTestModel());
    const canvas = document.createElement('canvas');
    const ready = vi.fn();
    const failed = vi.fn();
    const scene = createPetScene(canvas, ready, failed, {
      ...petCharacters.ootengu,
      entrance: 'missing_opening',
    });

    await waitFor(() => expect(failed).toHaveBeenCalledWith('当前模型缺少动作：missing_opening'));
    stepFrame(40);
    expect(ready).toHaveBeenCalledOnce();

    scene.play('missing_action');
    expect(failed).toHaveBeenCalledWith('当前模型缺少动作：missing_action');

    const hitReply = vi.fn();
    scene.hitTest(12, 24, hitReply);
    expect(gpu.request).toHaveBeenCalledWith(12, 24, hitReply);

    reducedMotion = false;
    motionChange?.();

    gpu.render.mockImplementationOnce(() => {
      throw new Error('gl context lost');
    });
    stepFrame(100);
    expect(failed).toHaveBeenCalledWith('3D 绘制失败：Error: gl context lost');
    scene.dispose();
  });

  it('在着色器预热期间释放场景时安全中止后续挂载', async () => {
    let releaseCompile = () => {};
    gpu.compile.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          releaseCompile = resolve;
        }),
    );
    gpu.load.mockResolvedValueOnce(createPetTestModel());
    const canvas = document.createElement('canvas');
    const ready = vi.fn();
    const failed = vi.fn();
    const scene = createPetScene(canvas, ready, failed, petCharacters.ootengu);

    await waitFor(() => expect(gpu.compile).toHaveBeenCalled());
    scene.dispose();
    releaseCompile();
    await Promise.resolve();
    await Promise.resolve();
    stepFrame(32);
    expect(ready).not.toHaveBeenCalled();
    expect(failed).not.toHaveBeenCalled();
  });
});
