/** @file 验证三维场景的加载竞态、暂停恢复和关闭后资源释放；不模拟游戏动作数据。 */
import { waitFor } from '@testing-library/react';
import { createPetTestModel } from './pet-scene-asset';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AnimationClip, Group, Texture, TextureLoader } from 'three';
import { petCharacters } from '../../src/features/desktop-pet/model/pet-catalog';
import { createPetScene } from '../../src/features/desktop-pet/renderer/pet-scene';

/** 仅隔离 GPU 和异步网络，场景、模型、骨骼混合器均使用真实 Three.js 对象。 */
const gpu = vi.hoisted(() => ({
  load: vi.fn(),
  render: vi.fn(),
  sample: vi.fn(),
  dispose: vi.fn(),
  release: vi.fn(),
  ratio: vi.fn(),
  projections: [] as number[][],
}));
/** parser 控制首个解析器分片到达的时机，验证关闭后不会再请求模型。 */
const parser = vi.hoisted(() => {
  /** release 放行解析器；pending 在首个场景关闭前保持未完成。 */
  let release = () => {};
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { release, pending };
});
/** 保留可观察的采样时刻，检查飞蝶和微光不会成为可点击区域。 */
vi.mock('../../src/features/desktop-pet/renderer/pet-alpha-hit', () => ({
  createPetAlphaHit: () => ({ request: vi.fn(), sample: gpu.sample }),
}));
vi.mock('three', async (importOriginal) => {
  /** actual 保留原库对象及真实动画计算。 */
  const actual = await importOriginal<typeof import('three')>();
  return {
    ...actual,
    WebGLRenderer: (await import('./pet-renderer-fixture')).mockRenderer(actual, gpu),
  };
});
vi.mock('three/addons/loaders/GLTFLoader.js', async () => {
  parser.release();
  await parser.pending;
  return {
    GLTFLoader: class {
      /** 可控地完成加载，用于检查关闭后迟到的响应。 */
      loadAsync = gpu.load;
    },
  };
});

describe('三维桌宠场景生命周期', () => {
  /** callbacks 保存浏览器帧回调；counter 为测试中的帧请求编号。 */
  let callbacks: Map<number, FrameRequestCallback>;
  let counter = 0;
  beforeEach(() => {
    vi.clearAllMocks();
    gpu.projections.length = 0;
    callbacks = new Map();
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      callbacks.set(++counter, callback);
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
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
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
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  /** 执行下一帧，不依赖真实计时器。@param time 单调时间戳。@returns 无返回值。 */
  function frame(time: number): void {
    /** entry 为当前排队的第一项，执行前移除以模拟浏览器单次回调。 */
    const entry = callbacks.entries().next().value;
    if (!entry) return;
    callbacks.delete(entry[0]);
    entry[1](time);
  }

  it('窗口先关闭时，迟到的模型不会重新显示并会立即释放', async () => {
    /** complete 控制异步加载返回的时机；asset 为迟到的模型。 */
    const asset = createPetTestModel();
    let complete: (value: ReturnType<typeof createPetTestModel>) => void = () => {};
    gpu.load.mockReturnValueOnce(
      new Promise((resolve) => {
        complete = resolve;
      }),
    );
    const ready = vi.fn();
    const geometryDisposed = vi.spyOn(asset.geometry, 'dispose');
    const controller = createPetScene(document.createElement('canvas'), ready, vi.fn());
    await waitFor(() => expect(gpu.load).toHaveBeenCalledOnce());
    controller.dispose();
    complete(asset);
    await waitFor(() => expect(geometryDisposed).toHaveBeenCalledOnce());
    expect(ready).not.toHaveBeenCalled();
  });

  it('模型请求失败时提供可见错误，隐藏页面时暂停帧请求', async () => {
    /** failed 接收请求失败原因，controller 负责移除监听。 */
    const failed = vi.fn();
    gpu.load.mockRejectedValueOnce('资源缺失');
    const controller = createPetScene(document.createElement('canvas'), vi.fn(), failed);
    await waitFor(() => expect(failed).toHaveBeenCalledWith(expect.stringContaining('资源缺失')));
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(callbacks.size).toBe(0);
    controller.dispose();
  });

  it('减少动态效果时不自动登场或绘制动态特效，模型和命中采样仍保留', async () => {
    /** asset 使用真实场景对象；系统偏好在场景创建前明确设为减少动态效果。 */
    const asset = createPetTestModel();
    vi.mocked(window.matchMedia).mockReturnValue({
      matches: true,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    } as unknown as MediaQueryList);
    gpu.load.mockResolvedValueOnce(asset);
    const canvas = document.createElement('canvas');
    const ready = vi.fn();
    const controller = createPetScene(canvas, ready, vi.fn(), petCharacters.shiranui);
    await vi.dynamicImportSettled();
    frame(40);
    expect(ready).toHaveBeenCalledOnce();
    for (let time = 40; time <= 200; time += 40) frame(time);
    expect(canvas.dataset.petAction).toBe('idle');
    expect(gpu.render.mock.calls.length).toBe(gpu.sample.mock.calls.length * 2);
    expect(gpu.render).toHaveBeenCalled();
    controller.dispose();
  });

  it('待机、两段舞蹈、展扇和登场切换时始终使用同一相机投影，不产生忽大忽小', async () => {
    /** canvas 使用预留扇羽后的实际尺寸；asset 保留真实动画混合器。 */
    const canvas = document.createElement('canvas');
    Object.defineProperties(canvas, { clientWidth: { value: 528 }, clientHeight: { value: 323 } });
    const asset = createPetTestModel();
    const ready = vi.fn();
    gpu.load.mockResolvedValueOnce(asset);
    const failed = vi.fn();
    const controller = createPetScene(canvas, ready, failed, petCharacters.shiranui);
    await vi.dynamicImportSettled();
    frame(40);
    expect(ready).toHaveBeenCalledOnce();
    /** time 只推进动画，相机投影不应该随片段或时间变化。 */
    let time = 0;
    for (const action of ['idle', 'book', 'book2', 'pose', 'born', 'idle']) {
      controller.play(action);
      frame((time += 40));
      frame((time += 40));
    }
    expect(gpu.projections.length).toBeGreaterThan(12);
    gpu.projections.forEach((projection) => expect(projection).toEqual(gpu.projections[0]));
    expect(failed).not.toHaveBeenCalled();
    controller.dispose();
  });

  it('不知火首帧只加载主体，蝶舞开始后加载并复用附属资源', async () => {
    /** textures、asset 分别模拟本机贴图与原版模型的异步交付。 */
    const textures = vi
      .spyOn(TextureLoader.prototype, 'loadAsync')
      .mockImplementation(async () => new Texture());
    const asset = createPetTestModel();
    gpu.load.mockImplementation(async (path: string) => {
      if (path === petCharacters.shiranui.model) return asset;
      return { scene: new Group(), animations: [new AnimationClip('fly', 1, [])] };
    });
    /** controller 使用真实动画，驱动动作切换及资源加载。 */
    const ready = vi.fn();
    const controller = createPetScene(
      document.createElement('canvas'),
      ready,
      vi.fn(),
      petCharacters.shiranui,
    );
    try {
      await vi.dynamicImportSettled();
      frame(40);
      expect(ready).toHaveBeenCalledOnce();
      expect(gpu.load.mock.calls).toEqual([[petCharacters.shiranui.model]]);
      expect(textures).not.toHaveBeenCalled();
      controller.play('book');
      expect(textures).not.toHaveBeenCalled();
      controller.play('book2');
      await vi.dynamicImportSettled();
      expect(textures).toHaveBeenCalledTimes(8);
      expect(gpu.load.mock.calls.slice(1).map(([path]) => path)).toEqual([
        expect.stringContaining('/backdrop/lantern.glb'),
        expect.stringContaining('/backdrop/water-flow.glb'),
        expect.stringContaining('/butterfly/book2-butterfly.glb'),
      ]);
      controller.play('book2');
      await vi.dynamicImportSettled();
      expect(textures).toHaveBeenCalledTimes(8);
      expect(gpu.load).toHaveBeenCalledTimes(4);
    } finally {
      controller.dispose();
    }
  });
});
