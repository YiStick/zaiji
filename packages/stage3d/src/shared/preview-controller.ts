/** @file 供图鉴详情区与单模型预览复用的统一 3D 轨道预览控制器（零上下文重建热切 4 档 + 高刷/空闲节能）。 */
import {
  AnimationMixer,
  Box3,
  LoopOnce,
  LoopRepeat,
  PerspectiveCamera,
  Scene,
  Vector3,
  type AnimationAction,
  type AnimationClip,
  type Object3D,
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
  type Stage3DQualityTier,
} from "../core/index.ts";
import { disposeThreeSubtree } from "./dispose-three.ts";
import { attachOrbitCamera } from "./viewport-orbit.ts";
import type {
  StagePreviewOptions,
  StagePreviewStage,
} from "./viewport-types.ts";

export type { StagePreviewOptions, StagePreviewStage };

/** 创建可交互的统一 3D 模型预览舞台，支持 4 档热切换、高刷休眠与 15 秒空闲降帧。 */
export function createStagePreviewStage(
  canvas: HTMLCanvasElement,
  options: StagePreviewOptions,
): StagePreviewStage {
  const { modelUrl, scale = 1, yaw = 0, floorOffset = 0 } = options;
  let quality: Stage3DQualityTier = normalizeStage3DQuality(
    options.quality ?? DEFAULT_STAGE3D_QUALITY,
  );
  const renderer = createStageWebGLRenderer(canvas, {
    antialias: true,
    powerPreference: "low-power",
  });
  const scene = new Scene();
  const camera = new PerspectiveCamera(30, 1, 0.1, 400);
  const target = new Vector3(0, 4, 0);
  const power = createStagePowerTracker(quality, "stage");
  let model: Object3D | undefined;
  let mixer: AnimationMixer | undefined;
  let clipByName = new Map<string, AnimationClip>();
  let fallbackClipName = "idle";
  let currentAction: AnimationAction | null = null;
  let currentActionName: string | undefined;
  let pendingAction: string | undefined;
  let disposed = false;
  let readyEmitted = false;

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
        disposed = true;
        loop.dispose();
        options.onError?.(`3D 预览绘制失败：${String(reason)}`);
      }
    },
    () => Boolean(model) && Boolean(mixer),
    () => false,
    power.initialFps,
  );

  const wake = (): void => {
    power.markActive(quality, loop.setFps);
    loop.invalidate();
  };
  const orbit = attachOrbitCamera(canvas, camera, target, 24, {
    initialYaw: yaw,
    onInteract: wake,
  });

  function resize(): void {
    if (disposed) return;
    const w = Math.max(canvas.clientWidth, 1);
    const h = Math.max(canvas.clientHeight, 1);
    const dpr = window.devicePixelRatio || 1;
    renderer.setPixelRatio(
      resolveStage3DPixelRatio(w, h, dpr, quality, "stage"),
    );
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    loop.invalidate();
  }

  function startClip(name: string): boolean {
    const clip = clipByName.get(name);
    if (!mixer || !clip) return false;
    const nextAct = mixer.clipAction(clip);
    const isIdle = name === fallbackClipName;
    nextAct.reset();
    nextAct.setLoop(isIdle ? LoopRepeat : LoopOnce, isIdle ? Infinity : 1);
    nextAct.clampWhenFinished = !isIdle;
    if (currentAction && currentAction !== nextAct) currentAction.fadeOut(0.18);
    nextAct.fadeIn(0.18).play();
    currentAction = nextAct;
    currentActionName = name;
    options.onActionChange?.(name);
    wake();
    return true;
  }

  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();

  void import("three/addons/loaders/GLTFLoader.js")
    .then(({ GLTFLoader }) => new GLTFLoader().loadAsync(modelUrl))
    .then((gltf) => {
      if (disposed) return void disposeThreeSubtree(gltf.scene);
      model = gltf.scene;
      applyStageModelQuality(
        model,
        readStageMaterialQuality(renderer, 0, quality),
      );
      model.scale.setScalar(scale);
      options.onClipsLoaded?.(gltf.animations);
      clipByName = new Map(
        gltf.animations.filter((c) => c.duration > 0).map((c) => [c.name, c]),
      );
      fallbackClipName = clipByName.has("idle")
        ? "idle"
        : (clipByName.keys().next().value ?? "idle");
      if (clipByName.size > 0) {
        mixer = new AnimationMixer(model);
        mixer.addEventListener("finished", () => {
          if (!disposed && currentActionName !== fallbackClipName)
            startClip(fallbackClipName);
        });
      }
      model.updateMatrixWorld(true);
      const bounds = new Box3().setFromObject(model, true);
      const center = bounds.getCenter(new Vector3());
      const size = bounds.getSize(new Vector3());
      model.position.set(-center.x, -bounds.min.y + floorOffset, -center.z);
      const maxDim = Math.max(size.y, size.x * 0.85, 8);
      orbit.fit(
        Math.max(size.y * 0.48, 2),
        (maxDim / (2 * Math.tan((camera.fov * Math.PI) / 360))) * 1.38,
      );
      scene.add(model);
      const req = pendingAction;
      pendingAction = undefined;
      if (!req || !startClip(req)) startClip(fallbackClipName);
      loop.invalidate();
    })
    .catch((reason) => {
      if (!disposed) options.onError?.(`3D 预览加载失败：${String(reason)}`);
    });

  return {
    playAction: (clipName) =>
      mixer ? startClip(clipName) : ((pendingAction = clipName), true),
    setQuality(next) {
      if (disposed) return;
      quality = normalizeStage3DQuality(next);
      if (model)
        applyStageModelQuality(
          model,
          readStageMaterialQuality(renderer, 0, quality),
        );
      wake();
      resize();
    },
    resetView: () => orbit.reset(),
    dispose() {
      disposed = true;
      loop.dispose();
      observer.disconnect();
      orbit.dispose();
      mixer?.stopAllAction();
      if (model) {
        mixer?.uncacheRoot(model);
        disposeThreeSubtree(model);
      }
      scene.clear();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
