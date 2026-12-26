/** @file 单画布持久 WebGLRenderer 下的模型热插拔槽位与真实帧缓冲 MSAA 材质质量收敛。 */
import {
  AnimationMixer,
  LoopOnce,
  LoopRepeat,
  type AnimationAction,
  type AnimationClip,
  type PerspectiveCamera,
  type Scene,
} from "three";
import {
  STAGE3D_QUALITY_PROFILES,
  readStageMaterialQuality,
  type Stage3DQualityTier,
  type StageMaterialQuality,
} from "../core/index.ts";
import type { Stage3DLoadedPayload, StageLoopMode } from "../types.ts";
import {
  applySubtreeWireframe,
  frameModelInStageScene,
  type OrbitCameraBinding,
} from "./viewport-orbit.ts";
import type { StageWebGLRendererLike } from "./viewport-types.ts";

/** 结合渲染器真实帧缓冲 MSAA 能力与当前档位收敛材质配置，避免 0 采样缓冲开启 alphaToCoverage 产生噪点。 */
export function resolveViewportMaterialQuality(
  renderer: StageWebGLRendererLike,
  tier: Stage3DQualityTier,
  contextCreatedWithAntialias: boolean,
): StageMaterialQuality {
  if (
    typeof renderer.getContext === "function" &&
    typeof renderer.getContextAttributes === "function" &&
    renderer.capabilities
  ) {
    return readStageMaterialQuality(
      {
        getContext: renderer.getContext,
        getContextAttributes: renderer.getContextAttributes,
        capabilities: renderer.capabilities,
      },
      undefined,
      tier,
    );
  }
  const profile = STAGE3D_QUALITY_PROFILES[tier];
  const maxAniso = renderer.capabilities?.getMaxAnisotropy() ?? 16;
  return {
    alphaToCoverage: contextCreatedWithAntialias && profile.maxSamples > 0,
    anisotropy: Math.max(1, Math.min(profile.anisotropy, maxAniso)),
    contactShadow: profile.contactShadow,
  };
}

/** 模型插槽控制器接口。 */
export interface ViewportModelSlot {
  readonly currentPayload: () => Stage3DLoadedPayload | null;
  readonly replacePayload: (
    next: Stage3DLoadedPayload | null,
    wireframe: boolean,
    actionName: string,
    loopMode: StageLoopMode,
    refitOrbit?: boolean,
  ) => void;
  readonly playAction: (name: string, loopMode: StageLoopMode) => void;
  readonly setWireframe: (wireframe: boolean) => void;
  readonly refreshQuality: () => void;
  readonly updateMixer: (dt: number) => void;
  readonly clear: () => void;
}

/** 创建绑定在持久 Scene 与渲染器上的模型热切换插槽，确保旧材质在存活渲染器上安全释放 WebGLProgram。 */
export function createViewportModelSlot(
  scene: Scene,
  camera: PerspectiveCamera,
  orbit: OrbitCameraBinding,
  applyQualityToRoot: (root: Stage3DLoadedPayload["root"]) => void,
): ViewportModelSlot {
  let activePayload: Stage3DLoadedPayload | null = null;
  let mixer: AnimationMixer | null = null;
  let clipByName = new Map<string, AnimationClip>();
  let currentClipAction: AnimationAction | null = null;

  function detachCurrent(): void {
    if (!activePayload || !mixer) return;
    mixer.stopAllAction();
    mixer.uncacheRoot(activePayload.root);
    mixer = null;
    scene.remove(activePayload.root);
    clipByName.clear();
    currentClipAction = null;
    activePayload = null;
  }

  function playAction(name: string, loopMode: StageLoopMode): void {
    if (!activePayload || !mixer) return;
    const clip = clipByName.get(name) ?? activePayload.animations[0];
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
  }

  return {
    currentPayload: () => activePayload,
    replacePayload(next, wireframe, actionName, loopMode, refitOrbit = true) {
      if (next === activePayload) return;
      detachCurrent();
      if (!next) return;
      activePayload = next;
      if (refitOrbit) {
        const framed = frameModelInStageScene(scene, next.root, camera.fov);
        orbit.fit(framed.targetY, framed.baseDist);
      }
      applyQualityToRoot(next.root);
      applySubtreeWireframe(next.root, wireframe);
      mixer = new AnimationMixer(next.root);
      clipByName = new Map(next.animations.map((c) => [c.name, c]));
      currentClipAction = null;
      playAction(actionName, loopMode);
    },
    playAction,
    setWireframe: (w) => {
      if (activePayload) applySubtreeWireframe(activePayload.root, w);
    },
    refreshQuality: () => {
      if (activePayload) applyQualityToRoot(activePayload.root);
    },
    updateMixer: (dt) => mixer?.update(dt),
    clear: detachCurrent,
  };
}
