/** @file 验证高精度透明目标的原生尺寸、模型与特效提交顺序、异常恢复和独占资源释放。 */
import { createStageRenderSurface as createPetRenderSurface } from '@zaiji/stage3d/core';
import {
  Mesh,
  OrthographicCamera,
  Scene,
  type Camera,
  type Object3D,
  type WebGLRenderer,
  type WebGLRenderTarget,
} from 'three';
import { describe, expect, it, vi } from 'vitest';

/** 隔离 GPU，但保留真实离屏目标、纹理、材质与几何体。@returns 可观察的渲染状态。 */
function createRenderer() {
  /** current 为当前绘制目标；targets 记录每次绘制究竟提交到高精度目标还是原生画布。 */
  let current: WebGLRenderTarget | null = null;
  const targets: Array<WebGLRenderTarget | null> = [];
  const renderer = {
    autoClear: false,
    capabilities: { maxSamples: 4, maxTextureSize: 8192 },
    setClearColor: vi.fn(),
    clearDepth: vi.fn(),
    setPixelRatio: vi.fn(),
    setSize: vi.fn(),
    compileAsync: vi.fn(async () => {
      targets.push(current);
    }),
    getRenderTarget: () => current,
    setRenderTarget: (target: WebGLRenderTarget | null) => {
      current = target;
    },
    render: vi.fn<(scene: Object3D, camera: Camera) => void>(() => {
      targets.push(current);
    }),
  };
  return { renderer, targets, typed: renderer as unknown as WebGLRenderer };
}

describe('所有桌宠共用高精度绘制表面', () => {
  it('预热使用实际离屏与屏幕目标，等待或编译失败时都恢复原目标', async () => {
    /** gpu、surface 使用真实高精度表面，编译观察与绘制相同的目标配置。 */
    const gpu = createRenderer();
    const surface = createPetRenderSurface(gpu.typed);
    await surface.prepare(new Scene(), new OrthographicCamera());
    expect(gpu.targets[0]).not.toBeNull();
    expect(gpu.targets[1]).toBeNull();
    expect(gpu.renderer.render).not.toHaveBeenCalled();
    gpu.renderer.compileAsync.mockRejectedValueOnce(new Error('编译失败'));
    await expect(surface.prepare(new Scene(), new OrthographicCamera())).rejects.toThrow(
      '编译失败',
    );
    expect(gpu.renderer.getRenderTarget()).toBeNull();
    surface.dispose();
  });

  it('保留原生画布尺寸，极致档 3× 超采样模型和特效均先离屏绘制并分别提交，关闭后释放目标和提交网格', () => {
    /** gpu、surface 是测试独占的驱动与实际表面。 */
    const gpu = createRenderer();
    const surface = createPetRenderSurface(gpu.typed, 'ultra', 'desktop');
    expect(surface.resize(364, 323, 1.5)).toBe(2);
    expect(gpu.renderer.setPixelRatio).toHaveBeenCalledWith(1.5);
    expect(gpu.renderer.setSize).toHaveBeenCalledWith(364, 323, false);
    const model = new Scene();
    const effects = new Scene();
    const camera = new OrthographicCamera();
    surface.model(model, camera);
    /** target 是实际创建的高精度目标，其尺寸不能与默认原生画布混淆。 */
    const target = gpu.targets[0];
    expect(target?.width).toBe(1092);
    expect(target?.height).toBe(969);
    expect(target?.samples).toBe(4);
    surface.effects(() => gpu.renderer.render(effects, camera));
    expect(gpu.targets).toEqual([target, null, target, null]);
    expect(gpu.renderer.autoClear).toBe(false);
    expect(gpu.renderer.getRenderTarget()).toBeNull();
    const quad = gpu.renderer.render.mock.calls[1][0].children[0];
    if (!(quad instanceof Mesh) || !target) throw new Error('缺少真实提交网格或目标');
    const releaseTarget = vi.spyOn(target, 'dispose');
    const releaseGeometry = vi.spyOn(quad.geometry, 'dispose');
    if (Array.isArray(quad.material)) throw new Error('提交网格不应使用多材质');
    const releaseMaterial = vi.spyOn(quad.material, 'dispose');
    surface.dispose();
    expect(releaseTarget).toHaveBeenCalledOnce();
    expect(releaseGeometry).toHaveBeenCalledOnce();
    expect(releaseMaterial).toHaveBeenCalledOnce();
  });

  it('舞蹈沿用透明清屏，依次合成舞蹈图层和人物', () => {
    /** stage 绘制倒影、灯光等独立像素，model 保持原有模型深度。 */
    const gpu = createRenderer();
    const surface = createPetRenderSurface(gpu.typed);
    const stage = new Scene();
    const model = new Scene();
    const camera = new OrthographicCamera();
    /** clearing 记录各遍绘制是否会清除上一遍的颜色。 */
    const clearing: boolean[] = [];
    gpu.renderer.render.mockImplementation(() => {
      clearing.push(gpu.renderer.autoClear);
    });
    surface.stage(model, camera, stage);
    expect(gpu.renderer.render.mock.calls).toEqual([
      [stage, camera],
      [model, camera],
    ]);
    expect(clearing).toEqual([true, false]);
    expect(gpu.renderer.clearDepth).toHaveBeenCalledOnce();
    expect(gpu.renderer.setClearColor).not.toHaveBeenCalled();
    expect(gpu.renderer.getRenderTarget()).toBeNull();
    expect(gpu.renderer.autoClear).toBe(false);
    surface.dispose();
  });

  it('绘制或特效失败时恢复原生目标与清屏策略，避免后续帧和命中采样读取错误目标', () => {
    /** gpu、surface 模拟实际运行中某次 GPU 绘制失败。 */
    const gpu = createRenderer();
    const surface = createPetRenderSurface(gpu.typed);
    surface.resize(364, 323, 1);
    gpu.renderer.render.mockImplementationOnce(() => {
      throw new Error('模拟绘制失败');
    });
    expect(() => surface.model(new Scene(), new OrthographicCamera())).toThrow('模拟绘制失败');
    expect(gpu.renderer.getRenderTarget()).toBeNull();
    expect(gpu.renderer.autoClear).toBe(false);
    expect(() =>
      surface.effects(() => {
        throw new Error('模拟特效失败');
      }),
    ).toThrow('模拟特效失败');
    expect(gpu.renderer.getRenderTarget()).toBeNull();
    surface.dispose();
  });
});
