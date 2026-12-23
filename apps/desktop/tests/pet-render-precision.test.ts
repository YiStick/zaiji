// @vitest-environment jsdom
/** @file 验证 4 档渲染精度预算、旧 3 档无损迁移、离屏目标热切换释放、裁切材质预乘还原与帧率节流。 */
import {
  applyStageModelQuality,
  createStageFrameLoop,
  createStageRenderSurface,
  readStageMaterialQuality,
  resolveStage3DPixelRatio,
} from '@zaiji/stage3d/core';
import {
  BoxGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  OrthographicCamera,
  Scene,
  Texture,
  type Camera,
  type Object3D,
  type ShaderMaterial,
  type WebGLRenderer,
  type WebGLRenderTarget,
} from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_PET_RENDER_PRECISION,
  getPetRenderPrecisionProfile,
  normalizePetRenderPrecision,
} from '../src/features/desktop-pet/model/pet-render-precision';
import { disposePetModel } from '../src/features/desktop-pet/renderer/pet-model-resources';

function createMockGpu(maxSamples = 4) {
  let current: WebGLRenderTarget | null = null;
  const targets: Array<WebGLRenderTarget | null> = [];
  const renderer = {
    autoClear: false,
    capabilities: { maxSamples, maxTextureSize: 8192, getMaxAnisotropy: () => 16 },
    getContext: () => ({ SAMPLES: 32937, getParameter: () => maxSamples }),
    getContextAttributes: () => ({ antialias: true }),
    setPixelRatio: vi.fn(),
    setSize: vi.fn(),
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

describe('桌崽统一 4 档渲染精度与热切换', () => {
  afterEach(() => vi.restoreAllMocks());

  it('4 档分辨率、像素预算、MSAA、各向异性、帧率与旧 3 档无损迁移符合规范', () => {
    expect(DEFAULT_PET_RENDER_PRECISION).toBe('balanced');
    expect(normalizePetRenderPrecision('low')).toBe('eco');
    expect(normalizePetRenderPrecision('medium')).toBe('balanced');
    expect(normalizePetRenderPrecision('high')).toBe('high');
    expect(normalizePetRenderPrecision('ultra')).toBe('ultra');
    const expectedProfiles = [
      ['eco', 300_000, 0, 1, 20],
      ['balanced', 650_000, 2, 4, 30],
      ['high', 1_200_000, 4, 8, 30],
      ['ultra', 2_400_000, 4, 16, 60],
    ] as const;
    for (const [tier, pixelBudget, maxSamples, maxAnisotropy, fps] of expectedProfiles) {
      expect(getPetRenderPrecisionProfile(tier)).toMatchObject({
        pixelBudget,
        maxSamples,
        maxAnisotropy,
        fps,
      });
    }
    expect(resolveStage3DPixelRatio(528, 323, 1.5, 'eco', 'desktop')).toBe(1);
    expect(resolveStage3DPixelRatio(528, 323, 1.5, 'balanced', 'desktop')).toBe(1.5);
    expect(resolveStage3DPixelRatio(528, 323, 1.5, 'high', 'desktop')).toBe(2.25);
    const gpu = createMockGpu(4);
    expect(readStageMaterialQuality(gpu.typed, 0, 'eco')).toMatchObject({
      alphaToCoverage: false,
      anisotropy: 1,
    });
    expect(readStageMaterialQuality(gpu.typed, 2, 'balanced')).toMatchObject({
      alphaToCoverage: true,
      anisotropy: 4,
    });
    expect(readStageMaterialQuality(gpu.typed, 4, 'high')).toMatchObject({
      alphaToCoverage: true,
      anisotropy: 8,
    });
  });

  it('applyStageModelQuality 在 alphaToCoverage 由 true 切回 false 时完整恢复原始 premultipliedAlpha', () => {
    const tex = new Texture();
    const cutoutFalse = new MeshBasicMaterial({
      alphaTest: 0.3,
      premultipliedAlpha: false,
      map: tex,
    });
    const cutoutTrue = new MeshBasicMaterial({
      alphaTest: 0.3,
      premultipliedAlpha: true,
      map: tex,
    });
    const root = new Group();
    root.add(new Mesh(new BoxGeometry(), [cutoutFalse, cutoutTrue]));

    applyStageModelQuality(root, { alphaToCoverage: true, anisotropy: 8 });
    expect(cutoutFalse.alphaToCoverage).toBe(true);
    expect(cutoutFalse.premultipliedAlpha).toBe(true);
    expect(cutoutTrue.premultipliedAlpha).toBe(true);
    expect(tex.anisotropy).toBe(8);

    const prevVersion = cutoutFalse.version;
    applyStageModelQuality(root, { alphaToCoverage: false, anisotropy: 1 });
    expect(cutoutFalse.alphaToCoverage).toBe(false);
    expect(cutoutFalse.premultipliedAlpha).toBe(false);
    expect(cutoutFalse.version).toBeGreaterThan(prevVersion);
    expect(cutoutTrue.premultipliedAlpha).toBe(true);
    expect(tex.anisotropy).toBe(1);
    disposePetModel(root);
  });

  it('createStageRenderSurface 热切换精度仅在采样数变化时替换并释放旧目标，不触发上下文重建', () => {
    const gpu = createMockGpu(4);
    const surface = createStageRenderSurface(gpu.typed, 'balanced', 'desktop');
    surface.resize(528, 323, 1.5);
    const scene = new Scene();
    const camera = new OrthographicCamera();
    surface.model(scene, camera);
    const balancedTarget = gpu.targets[0];
    expect(balancedTarget?.samples).toBe(2);
    const disposeBalanced = vi.spyOn(balancedTarget!, 'dispose');

    const quad = gpu.renderer.render.mock.calls[1]?.[0].children[0];
    if (!(quad instanceof Mesh)) throw new Error('缺少真实提交网格');
    const blitMat = quad.material as ShaderMaterial;

    const highState = surface.setQuality('high');
    expect(highState.samples).toBe(4);
    expect(highState.materialQuality).toMatchObject({ alphaToCoverage: true, anisotropy: 8 });
    expect(disposeBalanced).toHaveBeenCalledOnce();
    surface.model(scene, camera);
    const highTarget = gpu.targets[2];
    expect(highTarget).not.toBe(balancedTarget);
    expect(highTarget?.samples).toBe(4);
    expect(blitMat.uniforms.image.value).toBe(highTarget?.texture);

    const disposeHigh = vi.spyOn(highTarget!, 'dispose');
    const ecoState = surface.setQuality('eco');
    expect(ecoState.samples).toBe(0);
    expect(ecoState.materialQuality).toMatchObject({ alphaToCoverage: false, anisotropy: 1 });
    expect(disposeHigh).toHaveBeenCalledOnce();
    surface.dispose();
  });

  it('createStageFrameLoop 支持 20/30 FPS 档位热切换且过渡期间不限帧', () => {
    const queue = new Map<number, FrameRequestCallback>();
    let seq = 0;
    let transitioning = false;
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      queue.set(++seq, cb);
      return seq;
    });
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((id) => queue.delete(id));
    const draw = vi.fn();
    const loop = createStageFrameLoop(
      draw,
      () => true,
      () => transitioning,
      20,
    );
    const tick = (ms: number) => {
      const first = queue.entries().next().value;
      if (!first) return;
      queue.delete(first[0]);
      first[1](ms);
    };
    tick(100);
    tick(135);
    expect(draw).toHaveBeenCalledTimes(1);
    tick(151);
    expect(draw).toHaveBeenCalledTimes(2);

    loop.setFps(30);
    tick(186);
    expect(draw).toHaveBeenCalledTimes(3);

    transitioning = true;
    tick(194);
    expect(draw).toHaveBeenCalledTimes(4);
    loop.dispose();
  });
});
