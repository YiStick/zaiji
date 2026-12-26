/** @file 供图鉴详情区与单模型预览复用的统一 3D 轨道预览控制器（零上下文重建热切 4 档 + 高刷/空闲节能）。 */
import {
  PerspectiveCamera,
  Scene,
  Vector3,
  type AnimationAction,
  type AnimationClip,
  type AnimationMixer,
  type Object3D,
  type WebGLRenderer,
} from "three";
import {
  DEFAULT_STAGE3D_QUALITY,
  applyStageModelQuality,
  createStageFrameLoop,
  createStagePowerTracker,
  createStageWebGLRenderer,
  normalizeStage3DQuality,
  readStageMaterialQuality,
  resolveStage3DPixelRatio,
  watchDevicePixelRatio,
} from "../core/index.ts";
import { disposeThreeSubtree } from "./dispose-three.ts";
import {
  NOOP_PREVIEW_STAGE,
  loadAndMountPreviewModel,
  transitionPreviewClip,
} from "./preview-loader.ts";
import { attachOrbitCamera } from "./viewport-orbit.ts";
import type {
  StagePreviewOptions,
  StagePreviewStage,
} from "./viewport-types.ts";

export type { StagePreviewOptions, StagePreviewStage };

/** 创建可交互的统一 3D 模型预览舞台，支持 4 档热切换、真实 MSAA 查询、跨屏 DPR 同步与幂等销毁。 */
export function createStagePreviewStage(
  canvas: HTMLCanvasElement,
  options: StagePreviewOptions,
): StagePreviewStage {
  let quality = normalizeStage3DQuality(
    options.quality ?? DEFAULT_STAGE3D_QUALITY,
  );
  let renderer: WebGLRenderer;
  try {
    renderer = createStageWebGLRenderer(canvas, {
      antialias: true,
      powerPreference: "low-power",
    });
  } catch (reason) {
    options.onError?.(`3D 预览初始化失败：${String(reason)}`);
    return NOOP_PREVIEW_STAGE;
  }
  const scene = new Scene();
  const camera = new PerspectiveCamera(30, 1, 0.1, 400);
  const power = createStagePowerTracker(quality, "stage");
  let model: Object3D | undefined;
  let mixer: AnimationMixer | undefined;
  let clipByName = new Map<string, AnimationClip>();
  let fallbackClipName = "idle";
  let currentAction: AnimationAction | null = null;
  let currentActionName: string | undefined;
  let pendingAction: string | undefined;
  let halted = false;
  let fullyDisposed = false;
  let readyEmitted = false;
  const isStopped = (): boolean => halted || fullyDisposed;
  const applyModelQuality = (root: Object3D): void =>
    applyStageModelQuality(
      root,
      readStageMaterialQuality(renderer, undefined, quality),
    );
  const loop = createStageFrameLoop(
    (delta, time) => {
      try {
        mixer?.update(delta);
        renderer.render(scene, camera);
        power.sync(quality, time, currentActionName, loop.setFps);
        if (model && !readyEmitted) {
          readyEmitted = true;
          options.onReady?.();
        }
      } catch (reason) {
        halted = true;
        loop.dispose();
        options.onError?.(`3D 预览绘制失败：${String(reason)}`);
      }
    },
    () => Boolean(model) && Boolean(mixer),
    () => false,
    power.initialFps,
  );
  const wake = (): void => {
    if (!isStopped()) {
      power.markActive(quality, loop.setFps);
      loop.invalidate();
    }
  };
  const orbit = attachOrbitCamera(canvas, camera, new Vector3(0, 4, 0), 24, {
    initialYaw: options.yaw ?? 0,
    onInteract: wake,
  });
  function resize(): void {
    if (isStopped()) return;
    const w = Math.max(canvas.clientWidth, 1);
    const h = Math.max(canvas.clientHeight, 1);
    renderer.setPixelRatio(
      resolveStage3DPixelRatio(
        w,
        h,
        window.devicePixelRatio || 1,
        quality,
        "stage",
      ),
    );
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    loop.invalidate();
  }
  function startClip(name: string): boolean {
    const nextAct = transitionPreviewClip(
      mixer,
      clipByName,
      fallbackClipName,
      currentAction,
      name,
    );
    if (!nextAct) return false;
    currentAction = nextAct;
    currentActionName = name;
    options.onActionChange?.(name);
    wake();
    return true;
  }
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  const stopDpr =
    typeof window.matchMedia === "function"
      ? watchDevicePixelRatio(resize)
      : () => undefined;
  resize();
  loadAndMountPreviewModel({
    modelUrl: options.modelUrl,
    scale: options.scale ?? 1,
    floorOffset: options.floorOffset ?? 0,
    scene,
    camera,
    orbit,
    isStopped,
    applyModelQuality,
    onClipsLoaded: options.onClipsLoaded,
    onFinishedNonFallback: (fb) => {
      if (currentActionName !== fb) startClip(fb);
    },
    onLoaded: (loaded) => {
      ({ model, mixer, clipByName, fallbackClipName } = loaded);
      const req = pendingAction;
      pendingAction = undefined;
      if (!req || !startClip(req)) startClip(fallbackClipName);
      loop.invalidate();
    },
    onError: (reason) =>
      options.onError?.(`3D 预览加载失败：${String(reason)}`),
  });
  return {
    playAction: (clipName) =>
      mixer ? startClip(clipName) : ((pendingAction = clipName), true),
    setQuality(next) {
      if (isStopped()) return;
      quality = normalizeStage3DQuality(next);
      if (model) applyModelQuality(model);
      wake();
      resize();
    },
    resetView: () => orbit.reset(),
    dispose() {
      if (fullyDisposed) return;
      fullyDisposed = true;
      halted = true;
      stopDpr();
      loop.dispose();
      observer.disconnect();
      orbit.dispose();
      mixer?.stopAllAction();
      if (model) {
        mixer?.uncacheRoot(model);
        disposeThreeSubtree(model);
      }
      model = undefined;
      mixer = undefined;
      currentAction = null;
      clipByName.clear();
      scene.clear();
      renderer.dispose();
    },
  };
}
