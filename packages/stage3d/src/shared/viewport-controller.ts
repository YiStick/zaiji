/** @file Three.js 骨骼动画混合器、零重建 4 档画质热切换与高刷/空闲节能渲染循环控制器。 */
import {
  AnimationMixer,
  LoopOnce,
  LoopRepeat,
  NoToneMapping,
  PCFSoftShadowMap,
  SRGBColorSpace,
  WebGLRenderer,
  type AnimationAction,
} from "three";
import {
  STAGE3D_QUALITY_PROFILES,
  applyStageModelQuality,
  createStageFrameLoop,
  createStagePowerTracker,
  normalizeStage3DQuality,
  resolveStage3DPixelRatio,
  type Stage3DQualityTier,
} from "../core/index.ts";
import type { Stage3DLoadedPayload, StageLoopMode } from "../types.ts";
import { createStageSceneDecor } from "./stage-effects.ts";
import {
  applySubtreeWireframe,
  attachOrbitCamera,
  buildFramedStageScene,
} from "./viewport-orbit.ts";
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

/** 在目标 canvas 上初始化透明 WebGL 渲染器、4 档超采样过滤、骨骼动画混合器与节能帧循环。 */
export function mountStageViewport(
  canvas: HTMLCanvasElement,
  payload: Stage3DLoadedPayload,
  quality: Stage3DQualityTier,
  width: number,
  height: number,
  initial: ViewportDynamicState,
  rendererFactory?: () => StageWebGLRendererLike,
): MountedViewportHandle | null {
  let curQuality = normalizeStage3DQuality(quality);
  let profile = STAGE3D_QUALITY_PROFILES[curQuality];
  let renderer: StageWebGLRendererLike;
  try {
    renderer = rendererFactory
      ? rendererFactory()
      : new WebGLRenderer({
          canvas,
          alpha: true,
          antialias: profile.antialias,
          powerPreference: profile.powerPreference,
        });
  } catch {
    return null;
  }

  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = NoToneMapping;
  if (renderer.shadowMap) {
    renderer.shadowMap.enabled = profile.contactShadow;
    renderer.shadowMap.type = PCFSoftShadowMap;
  }
  renderer.setClearColor(0x000000, 0);
  const applyResolution = (): void => {
    const dpr = window.devicePixelRatio || 1;
    renderer.setPixelRatio(
      resolveStage3DPixelRatio(width, height, dpr, profile, "stage"),
    );
    renderer.setSize(width, height, false);
  };
  const applyQualityToModel = (): void => {
    applyStageModelQuality(
      payload.root,
      profile,
      renderer.capabilities?.getMaxAnisotropy() ?? 16,
    );
  };
  applyResolution();
  applyQualityToModel();

  const { scene, camera, keyLight, rimLight, target, baseDist, maxSpan } =
    buildFramedStageScene(payload.root, width, height, profile);
  const power = createStagePowerTracker(curQuality, "stage");
  const decor = createStageSceneDecor(scene, maxSpan, {
    particleCount: profile.particleCount,
    contactShadow: profile.contactShadow,
  });

  const mixer = new AnimationMixer(payload.root);
  const clipByName = new Map(payload.animations.map((c) => [c.name, c]));
  let currentClipAction: AnimationAction | null = null;
  let curState = initial;

  const playAction = (name: string, loopMode: StageLoopMode): void => {
    const clip = clipByName.get(name) ?? payload.animations[0];
    if (!clip) return;
    const nextAct = mixer.clipAction(clip);
    nextAct.reset();
    nextAct.setLoop(
      loopMode === "once" ? LoopOnce : LoopRepeat,
      loopMode === "once" ? 1 : Infinity,
    );
    nextAct.clampWhenFinished = loopMode === "once";
    if (currentClipAction && currentClipAction !== nextAct) {
      currentClipAction.fadeOut(0.18);
    }
    nextAct.fadeIn(0.18).play();
    currentClipAction = nextAct;
  };
  applySubtreeWireframe(payload.root, curState.wireframe);
  playAction(curState.activeAction, curState.loopMode);

  const loop = createStageFrameLoop(
    (delta, time) => {
      if (!curState.paused) {
        const dt = Math.min(delta, 0.06);
        mixer.update(dt);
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
    () => !curState.paused,
    () => false,
    power.initialFps,
  );

  const wake = (): void => {
    power.markActive(curQuality, loop.setFps);
    loop.invalidate();
  };
  const orbit = attachOrbitCamera(canvas, camera, target, baseDist, {
    onInteract: wake,
  });
  renderer.render(scene, camera);

  return {
    syncState(next) {
      const changed =
        next.activeAction !== curState.activeAction ||
        next.loopMode !== curState.loopMode;
      if (next.wireframe !== curState.wireframe) {
        applySubtreeWireframe(payload.root, next.wireframe);
      }
      curState = next;
      if (changed) playAction(next.activeAction, next.loopMode);
      wake();
    },
    setQuality(next) {
      const normalized = normalizeStage3DQuality(next);
      if (normalized === curQuality) return;
      curQuality = normalized;
      profile = STAGE3D_QUALITY_PROFILES[curQuality];
      if (renderer.shadowMap)
        renderer.shadowMap.enabled = profile.contactShadow;
      keyLight.castShadow = profile.contactShadow;
      if (!profile.contactShadow && keyLight.shadow.map) {
        keyLight.shadow.map.dispose();
        keyLight.shadow.map = null;
      }
      decor.setContactShadow(profile.contactShadow);
      rimLight.intensity = profile.rimLightIntensity;
      rimLight.visible = profile.rimLightIntensity > 0;
      applyResolution();
      applyQualityToModel();
      wake();
    },
    resetCamera: () => orbit.reset(),
    dispose() {
      loop.dispose();
      orbit.dispose();
      mixer.stopAllAction();
      mixer.uncacheRoot(payload.root);
      if (keyLight.shadow.map) {
        keyLight.shadow.map.dispose();
        keyLight.shadow.map = null;
      }
      scene.remove(payload.root);
      decor.dispose();
      // 仅释放 Three.js 内部缓存与着色器程序，不调用 forceContextLoss 以避免在 React StrictMode 二次挂载时毒化同一 canvas。
      renderer.dispose();
    },
  };
}
