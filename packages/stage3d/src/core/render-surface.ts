/** @file 统一离屏 MSAA + eco 零离屏直出绘制表面，支持运行期零重建热切换与按需单次 Blit 提交。 */
import type { Camera, Scene, WebGLRenderer } from "three";
import {
  readStageMaterialQuality,
  type StageMaterialQuality,
} from "./material-quality.ts";
import {
  DEFAULT_STAGE3D_QUALITY,
  type Stage3DQualityTier,
  type Stage3DRenderMode,
} from "./quality-profiles.ts";
import {
  getStage3DQualityProfile,
  normalizeStage3DQuality,
  resolveStageRenderResolution,
} from "./quality-resolution.ts";
import {
  createOffscreenRenderTarget,
  createStageSurfaceBlit,
  type StageRenderSurface,
  type StageRenderSurfaceState,
} from "./render-blit.ts";

export type { StageRenderSurface, StageRenderSurfaceState };

function resolveSamples(
  renderer: WebGLRenderer,
  tier: Stage3DQualityTier,
): number {
  return Math.max(
    0,
    Math.min(
      getStage3DQualityProfile(tier).maxSamples,
      renderer.capabilities.maxSamples,
    ),
  );
}

/** 创建统一透明绘制表面：balanced/high/ultra 走离屏 MSAA + 4-tap 缩采样，eco 零离屏直出。 */
export function createStageRenderSurface(
  renderer: WebGLRenderer,
  initialQuality: Stage3DQualityTier = DEFAULT_STAGE3D_QUALITY,
  mode: Stage3DRenderMode = "desktop",
): StageRenderSurface {
  let quality: Stage3DQualityTier = normalizeStage3DQuality(initialQuality);
  let samples = resolveSamples(renderer, quality);
  let target = createOffscreenRenderTarget(samples);
  let [directMode, lastW, lastH, lastDpr, disposed] = [
    samples === 0,
    1,
    1,
    1,
    false,
  ];
  const blit = createStageSurfaceBlit(target.texture);
  const materialQuality = (): StageMaterialQuality =>
    readStageMaterialQuality(renderer, samples, quality);
  const snapshotState = (particleScale: number): StageRenderSurfaceState => ({
    quality,
    samples,
    particleScale,
    materialQuality: materialQuality(),
  });

  function present(): void {
    const clear = renderer.autoClear;
    renderer.setRenderTarget(null);
    renderer.autoClear = true;
    try {
      renderer.render(blit.scene, blit.camera);
    } finally {
      renderer.autoClear = clear;
    }
  }

  function resize(width: number, height: number, deviceRatio: number): number {
    if (disposed) return 1;
    const safeW = Math.max(1, Math.floor(Number.isFinite(width) ? width : 1));
    const safeH = Math.max(1, Math.floor(Number.isFinite(height) ? height : 1));
    [lastW, lastH, lastDpr] = [safeW, safeH, deviceRatio];
    const res = resolveStageRenderResolution(
      deviceRatio,
      safeW,
      safeH,
      renderer.capabilities.maxTextureSize,
      quality,
      mode,
    );
    const device =
      Number.isFinite(deviceRatio) && deviceRatio > 0 ? deviceRatio : 1;
    const outRatio = Math.min(device, res.pixelRatio);
    const oversampled = res.pixelRatio > outRatio * 1.01;
    directMode = samples === 0 && !oversampled;
    renderer.setPixelRatio(outRatio);
    renderer.setSize(safeW, safeH, false);
    if (directMode) {
      target.setSize(1, 1);
      blit.setOffset(0, 0);
      return res.particleScale;
    }
    target.setSize(
      Math.max(1, Math.floor(safeW * res.pixelRatio)),
      Math.max(1, Math.floor(safeH * res.pixelRatio)),
    );
    const spread = oversampled ? 0.25 : 0;
    blit.setOffset(
      spread / Math.max(1, Math.floor(safeW * outRatio)),
      spread / Math.max(1, Math.floor(safeH * outRatio)),
    );
    return res.particleScale;
  }

  function withTarget(fn: () => void): void {
    const previous = renderer.getRenderTarget();
    const clear = renderer.autoClear;
    try {
      renderer.setRenderTarget(directMode ? null : target);
      fn();
    } finally {
      renderer.setRenderTarget(previous);
      renderer.autoClear = clear;
    }
  }

  return {
    get samples() {
      return samples;
    },
    get quality() {
      return quality;
    },
    get direct() {
      return directMode;
    },
    materialQuality,
    setQuality(next: Stage3DQualityTier): StageRenderSurfaceState {
      if (disposed) return snapshotState(1);
      quality = normalizeStage3DQuality(next);
      const nextSamples = resolveSamples(renderer, quality);
      if (nextSamples !== samples) {
        const old = target;
        samples = nextSamples;
        target = createOffscreenRenderTarget(samples);
        blit.setTexture(target.texture);
        old.dispose();
      }
      return snapshotState(resize(lastW, lastH, lastDpr));
    },
    async prepare(scene: Scene, view: Camera): Promise<void> {
      if (disposed) return;
      const previous = renderer.getRenderTarget();
      let pending: Promise<unknown>;
      try {
        renderer.setRenderTarget(directMode ? null : target);
        pending = renderer.compileAsync(scene, view);
      } finally {
        renderer.setRenderTarget(previous);
      }
      await (directMode
        ? pending
        : Promise.all([
            pending,
            renderer.compileAsync(blit.scene, blit.camera),
          ]));
    },
    resize,
    model(scene: Scene, view: Camera, presentNow = true): void {
      if (disposed) return;
      withTarget(() => {
        renderer.autoClear = true;
        renderer.render(scene, view);
        if (!directMode && presentNow) present();
      });
    },
    stage(scene: Scene, view: Camera, stage: Scene): void {
      if (disposed) return;
      withTarget(() => {
        renderer.autoClear = true;
        renderer.render(stage, view);
        renderer.clearDepth();
        renderer.autoClear = false;
        renderer.render(scene, view);
      });
    },
    effects(draw: () => void): void {
      if (disposed) return;
      withTarget(() => {
        draw();
        if (!directMode) present();
      });
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      target.dispose();
      blit.dispose();
    },
  };
}
