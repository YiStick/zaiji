/** @file 验证三维场景的加载竞态、暂停恢复和关闭后资源释放；不模拟游戏动作数据。 */
import { waitFor } from '@testing-library/react';
import { createPetTestModel } from './pet-scene-asset';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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
  compile: vi.fn<() => Promise<unknown>>(async () => {}),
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

  it('解析器仍在加载时关闭场景，不再请求模型且不重复释放渲染器', async () => {
    /** controller 在解析器到达前被关闭，ready 不应收到迟到的成功通知。 */
    const ready = vi.fn();
    const controller = createPetScene(document.createElement('canvas'), ready, vi.fn());
    controller.dispose();
    parser.release();
    await vi.dynamicImportSettled();
    expect(gpu.load).not.toHaveBeenCalled();
    expect(ready).not.toHaveBeenCalled();
    expect(gpu.dispose).toHaveBeenCalledOnce();
    expect(callbacks.size).toBe(0);
  });

  it('加载模型后持续绘制，暂停时保持姿势，关闭时释放资源', async () => {
    /** asset、canvas、ready 与 failed 为模型、画布和状态反馈。 */
    const asset = createPetTestModel();
    const canvas = document.createElement('canvas');
    const ready = vi.fn();
    const failed = vi.fn();
    const geometryDisposed = vi.spyOn(asset.geometry, 'dispose');
    gpu.load.mockResolvedValueOnce(asset);
    /** controller 是待验收的真实场景控制器。 */
    const controller = createPetScene(canvas, ready, failed, petCharacters.shiranui);
    controller.play('watch');
    await vi.dynamicImportSettled();
    await waitFor(() => expect(canvas.dataset.petAction).toBe('watch'));
    expect(ready).not.toHaveBeenCalled();
    expect(canvas.dataset.petModel).toBeUndefined();
    frame(40);
    expect(ready).toHaveBeenCalledOnce();
    expect(gpu.load).toHaveBeenCalledWith(petCharacters.shiranui.model);
    expect(canvas.dataset.petAction).toBe('watch');
    expect(canvas.dataset.petModel).toBe('ready');
    expect(gpu.ratio).toHaveBeenCalledWith(1);
    for (let time = 40; time <= 400; time += 40) frame(time);
    expect(gpu.render).toHaveBeenCalled();
    expect(gpu.render.mock.invocationCallOrder[0]).toBeLessThan(
      gpu.sample.mock.invocationCallOrder[0],
    );
    expect(gpu.render.mock.invocationCallOrder[1]).toBeLessThan(
      gpu.sample.mock.invocationCallOrder[0],
    );
    expect(gpu.sample.mock.invocationCallOrder[0]).toBeLessThan(
      gpu.render.mock.invocationCallOrder[2],
    );
    controller.pause(true);
    /** held 记录暂停后的骨骼作用结果。 */
    const held = asset.scene.position.x;
    frame(440);
    frame(480);
    expect(asset.scene.position.x).toBe(held);
    controller.interact();
    expect(canvas.dataset.petAction).toBe('touch_head');
    controller.pause(false);
    frame(520);
    controller.dispose();
    expect(geometryDisposed).toHaveBeenCalledOnce();
    expect(gpu.dispose).toHaveBeenCalledOnce();
    expect(gpu.release).toHaveBeenCalledOnce();
    expect(failed).not.toHaveBeenCalled();
    expect(callbacks.size).toBe(0);
  });

  it('异步编译期间不绘制模型，关闭后迟到的编译不会显示桌宠', async () => {
    /** complete 控制 GPU 编译到达，ready 只允许在未关闭的真实首帧后通知。 */
    let complete = () => {};
    const pending = new Promise<void>((resolve) => {
      complete = resolve;
    });
    gpu.load.mockResolvedValueOnce(createPetTestModel());
    gpu.compile.mockReturnValueOnce(pending);
    const ready = vi.fn();
    const controller = createPetScene(document.createElement('canvas'), ready, vi.fn());
    await waitFor(() => expect(gpu.compile).toHaveBeenCalledTimes(2));
    frame(40);
    expect(gpu.render).not.toHaveBeenCalled();
    expect(ready).not.toHaveBeenCalled();
    controller.dispose();
    complete();
    await vi.dynamicImportSettled();
    expect(ready).not.toHaveBeenCalled();
    expect(callbacks.size).toBe(0);
  });

  it('着色器预热失败明确报告，不能把未绘制模型标记为就绪', async () => {
    /** failed 保存真实编译错误；ready 不得收到虚假就绪通知。 */
    const failed = vi.fn();
    const ready = vi.fn();
    gpu.load.mockResolvedValueOnce(createPetTestModel());
    gpu.compile.mockRejectedValueOnce(new Error('着色器不可用'));
    const controller = createPetScene(document.createElement('canvas'), ready, failed);
    await waitFor(() =>
      expect(failed).toHaveBeenCalledWith(expect.stringContaining('着色器不可用')),
    );
    frame(40);
    expect(ready).not.toHaveBeenCalled();
    controller.dispose();
  });
});
