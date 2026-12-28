/** @file 供图鉴详情区与单模型预览复用的统一 3D 轨道预览控制器（同画布原地换模 + 4 档热切 + 上下文安全释放）。 */
import {
  PerspectiveCamera,
  Scene,
  Vector3,
  type AnimationAction,
  type AnimationClip,
  type AnimationMixer,
  type Object3D,
} from "three";
import {
  DEFAULT_STAGE3D_QUALITY,
  applyStageModelQuality,
  createStageFrameLoop,
  createStagePowerTracker,
  normalizeStage3DQuality,
  readStageMaterialQuality,
  releaseRendererContext,
  watchDevicePixelRatio,
} from "../core/index.ts";
import {
  NOOP_PREVIEW_STAGE,
  clearPreviewFrame,
  createPreviewRendererOrNull,
  loadAndMountPreviewModel,
  syncPreviewRendererSize,
  teardownPreviewModel,
  transitionPreviewClip,
} from "./preview-loader.ts";
import { attachOrbitCamera } from "./viewport-orbit.ts";
import type {
  StagePreviewModelInput,
  StagePreviewOptions,
  StagePreviewStage,
} from "./viewport-types.ts";

export type { StagePreviewModelInput, StagePreviewOptions, StagePreviewStage };

/** 创建可交互的统一 3D 模型预览舞台，支持同画布原地换模、4 档热切、AbortController 取消与上下文确定性释放。 */
export function createStagePreviewStage(
  canvas: HTMLCanvasElement,
  options: StagePreviewOptions,
): StagePreviewStage {
  let quality = normalizeStage3DQuality(
    options.quality ?? DEFAULT_STAGE3D_QUALITY,
  );
  const maybeRenderer = createPreviewRendererOrNull(canvas, options.onError);
  if (!maybeRenderer) return NOOP_PREVIEW_STAGE;
  const renderer = maybeRenderer;
  const [scene, camera] = [new Scene(), new PerspectiveCamera(30, 1, 0.1, 400)];
  const power = createStagePowerTracker(quality, "stage");
  let model: Object3D | undefined;
  let mixer: AnimationMixer | undefined;
  let clipByName = new Map<string, AnimationClip>();
  let fallbackClipName = "idle";
  let currentAction: AnimationAction | null = null;
  let currentActionName: string | undefined;
  let pendingAction: string | undefined;
  let loadAbort: AbortController | null = null;
  let [halted, fullyDisposed, readyEmitted] = [false, false, false];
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
    syncPreviewRendererSize(canvas, renderer, camera, quality);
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
  function resetMountedState(): void {
    model = mixer = undefined;
    currentActionName = pendingAction = undefined;
    currentAction = null;
    readyEmitted = false;
  }
  function mountModel(next: StagePreviewModelInput): void {
    const hadMountedModel = Boolean(model);
    loadAbort?.abort();
    teardownPreviewModel(model, mixer, clipByName);
    resetMountedState();
    if (hadMountedModel && !isStopped())
      clearPreviewFrame(renderer, scene, camera);
    loadAbort = new AbortController();
    loadAndMountPreviewModel({
      modelUrl: next.modelUrl,
      scale: next.scale ?? 1,
      floorOffset: next.floorOffset ?? 0,
      signal: loadAbort.signal,
      scene,
      camera,
      orbit,
      isStopped,
      applyModelQuality,
      onClipsLoaded: options.onClipsLoaded,
      onFinishedNonFallback: (fb) => currentActionName !== fb && startClip(fb),
      onLoaded: (res) => {
        ({ model, mixer, clipByName, fallbackClipName } = res);
        const req = pendingAction;
        pendingAction = undefined;
        if (!req || !startClip(req)) startClip(fallbackClipName);
        loop.invalidate();
      },
      onError: (e) => options.onError?.(`3D 预览加载失败：${String(e)}`),
    });
  }
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  const stopDpr =
    typeof window.matchMedia === "function"
      ? watchDevicePixelRatio(resize)
      : () => undefined;
  resize();
  mountModel(options);
  return {
    playAction: (clipName) =>
      isStopped()
        ? false
        : mixer
          ? startClip(clipName)
          : ((pendingAction = clipName), true),
    setModel(next) {
      if (isStopped()) return;
      orbit.reset(next.yaw ?? 0);
      mountModel(next);
    },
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
      [fullyDisposed, halted] = [true, true];
      loadAbort?.abort();
      loadAbort = null;
      teardownPreviewModel(model, mixer, clipByName);
      resetMountedState();
      stopDpr();
      loop.dispose();
      observer.disconnect();
      orbit.dispose();
      scene.clear();
      releaseRendererContext(canvas, renderer);
    },
  };
}
