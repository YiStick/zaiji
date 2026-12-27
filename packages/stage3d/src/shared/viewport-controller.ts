/** @file 单画布持久 Three.js 渲染器、零重建模型/尺寸/4 档画质热切换与节能帧循环控制器。 */
import type { Object3D } from "three";
import {
  STAGE3D_QUALITY_PROFILES,
  applyStageModelQuality,
  createStageFrameLoop,
  createStagePowerTracker,
  normalizeStage3DQuality,
  releaseRendererContext,
  resolveStage3DPixelRatio,
  watchDevicePixelRatio,
  type Stage3DQualityTier,
} from "../core/index.ts";
import type { Stage3DLoadedPayload } from "../types.ts";
import { createStageSceneDecor } from "./stage-effects.ts";
import {
  createViewportModelSlot,
  resolveViewportMaterialQuality,
} from "./viewport-model-slot.ts";
import { attachOrbitCamera } from "./viewport-orbit.ts";
import {
  buildFramedStageScene,
  initViewportRenderer,
  syncStageLightingQuality,
} from "./viewport-scene-framing.ts";
import type {
  MountedViewportHandle,
  StageWebGLRendererLike,
  ViewportDynamicState,
} from "./viewport-types.ts";

export type {
  MountedViewportHandle,
  StageWebGLRendererLike,
  ViewportDynamicState,
};

/** 在目标 canvas 上挂载持久透明 WebGL 渲染器，支持模型、尺寸与 4 档画质原地热切换。 */
export function mountStageViewport(
  canvas: HTMLCanvasElement,
  payload: Stage3DLoadedPayload | null,
  quality: Stage3DQualityTier,
  width: number,
  height: number,
  initial: ViewportDynamicState,
  rendererFactory?: () => StageWebGLRendererLike,
): MountedViewportHandle | null {
  let curQuality = normalizeStage3DQuality(quality);
  let profile = STAGE3D_QUALITY_PROFILES[curQuality];
  let curW = Math.max(1, Math.round(width));
  let curH = Math.max(1, Math.round(height));
  const initialAntialias = profile.antialias;
  const renderer = initViewportRenderer(canvas, profile, rendererFactory);
  if (!renderer) return null;
  const applyResolution = (): void => {
    renderer.setPixelRatio(
      resolveStage3DPixelRatio(
        curW,
        curH,
        window.devicePixelRatio || 1,
        profile,
        "stage",
      ),
    );
    renderer.setSize(curW, curH, false);
  };
  const applyQualityToRoot = (root: Object3D): void =>
    applyStageModelQuality(
      root,
      resolveViewportMaterialQuality(renderer, curQuality, initialAntialias),
      renderer.capabilities?.getMaxAnisotropy() ?? 16,
    );
  applyResolution();
  const { scene, camera, keyLight, rimLight, target, baseDist, maxSpan } =
    buildFramedStageScene(payload?.root ?? null, curW, curH, profile);
  const power = createStagePowerTracker(curQuality, "stage");
  const decor = createStageSceneDecor(scene, maxSpan, {
    particleCount: profile.particleCount,
    contactShadow: profile.contactShadow,
  });
  let curState = initial;
  let disposed = false;
  const wake = (): void => {
    if (!disposed) {
      power.markActive(curQuality, loop.setFps);
      loop.invalidate();
    }
  };
  const orbit = attachOrbitCamera(canvas, camera, target, baseDist, {
    onInteract: wake,
  });
  const slot = createViewportModelSlot(
    scene,
    camera,
    orbit,
    applyQualityToRoot,
  );
  if (payload) {
    slot.replacePayload(
      payload,
      curState.wireframe,
      curState.activeAction,
      curState.loopMode,
      false,
    );
  }
  const loop = createStageFrameLoop(
    (delta, time) => {
      if (!curState.paused) {
        const dt = Math.min(delta, 0.06);
        slot.updateMixer(dt);
        if (curState.autoRotate && !orbit.isDragging())
          orbit.rotateAuto(dt * 0.45);
        decor.update({
          dt,
          activeAction: curState.activeAction,
          backdropOpacity: curState.backdropOpacity,
          totemVisible: curState.totemVisible,
          particlesEnabled: curState.particlesEnabled,
        });
      }
      renderer.render(scene, camera);
      power.sync(curQuality, time, curState.activeAction, loop.setFps);
    },
    () => !curState.paused && slot.currentPayload() !== null,
    () => false,
    power.initialFps,
  );
  const stopDpr =
    typeof window.matchMedia === "function"
      ? watchDevicePixelRatio(() => {
          applyResolution();
          wake();
        })
      : () => undefined;
  renderer.render(scene, camera);
  return {
    setPayload(next) {
      if (disposed || next === slot.currentPayload()) return;
      slot.replacePayload(
        next,
        curState.wireframe,
        curState.activeAction,
        curState.loopMode,
        true,
      );
      renderer.render(scene, camera);
      wake();
    },
    resize(nextW, nextH) {
      if (disposed) return;
      const safeW = Math.max(1, Math.round(nextW));
      const safeH = Math.max(1, Math.round(nextH));
      if (safeW === curW && safeH === curH) return;
      curW = safeW;
      curH = safeH;
      camera.aspect = curW / curH;
      camera.updateProjectionMatrix();
      applyResolution();
      wake();
    },
    syncState(next) {
      if (disposed) return;
      const changed =
        next.activeAction !== curState.activeAction ||
        next.loopMode !== curState.loopMode;
      if (next.wireframe !== curState.wireframe)
        slot.setWireframe(next.wireframe);
      curState = next;
      if (changed) slot.playAction(next.activeAction, next.loopMode);
      wake();
    },
    setQuality(next) {
      if (disposed) return;
      const normalized = normalizeStage3DQuality(next);
      if (normalized === curQuality) return;
      curQuality = normalized;
      profile = STAGE3D_QUALITY_PROFILES[curQuality];
      syncStageLightingQuality(keyLight, rimLight, profile, renderer.shadowMap);
      decor.setContactShadow(profile.contactShadow);
      applyResolution();
      slot.refreshQuality();
      wake();
    },
    resetCamera: () => orbit.reset(),
    dispose() {
      if (disposed) return;
      disposed = true;
      stopDpr();
      loop.dispose();
      orbit.dispose();
      slot.clear();
      keyLight.shadow.map?.dispose();
      keyLight.shadow.map = null;
      decor.dispose();
      releaseRendererContext(canvas, renderer);
    },
  };
}
