/** @file 单模型 3D 预览舞台 GLB 可取消加载、显存拆卸、包围盒落地居中对齐与相机取景辅助。 */
import {
  AnimationMixer,
  Box3,
  LoopOnce,
  LoopRepeat,
  Vector3,
  type AnimationAction,
  type AnimationClip,
  type Object3D,
  type PerspectiveCamera,
  type Scene,
} from "three";
import {
  createStageWebGLRenderer,
  resolveStage3DPixelRatio,
  type Stage3DQualityTier,
} from "../core/index.ts";
import { disposeThreeSubtree } from "./dispose-three.ts";
import { parseGlbArrayBuffer } from "./glb-loader.ts";
import type { OrbitCameraBinding } from "./viewport-orbit.ts";
import type {
  StagePreviewStage,
  StageWebGLRendererLike,
} from "./viewport-types.ts";

/** WebGL 初始化失败时返回的安全空操作预览控制柄。 */
export const NOOP_PREVIEW_STAGE: StagePreviewStage = {
  playAction: () => false,
  setModel: () => undefined,
  setQuality: () => undefined,
  resetView: () => undefined,
  dispose: () => undefined,
};

/** 预览舞台加载完成后的挂载上下文。 */
export interface PreviewLoadedGltfResult {
  readonly model: Object3D;
  readonly mixer: AnimationMixer | undefined;
  readonly clipByName: Map<string, AnimationClip>;
  readonly fallbackClipName: string;
}

/** 按画布物理尺寸与当前画质档位同步预览渲染器像素比及透视相机宽高比。 */
export function syncPreviewRendererSize(
  canvas: HTMLCanvasElement,
  renderer: Pick<StageWebGLRendererLike, "setPixelRatio" | "setSize">,
  camera: PerspectiveCamera,
  quality: Stage3DQualityTier,
): void {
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
}

/** 初始化低功耗抗锯齿预览 WebGLRenderer，失败时回调 onError 并返回 null。 */
export function createPreviewRendererOrNull(
  canvas: HTMLCanvasElement,
  onError?: (msg: string) => void,
) {
  try {
    return createStageWebGLRenderer(canvas, {
      antialias: true,
      powerPreference: "low-power",
    });
  } catch (reason) {
    onError?.(`3D 预览初始化失败：${String(reason)}`);
    return null;
  }
}

/** 卸载旧模型后立即清空帧缓冲并渲染空场景，防止新模型加载失败残留旧角色像素。 */
export function clearPreviewFrame(
  renderer: Pick<StageWebGLRendererLike, "render"> & { clear?: () => void },
  scene: Scene,
  camera: PerspectiveCamera,
): void {
  try {
    renderer.clear?.();
    renderer.render(scene, camera);
  } catch {
    /* 卸模透明清屏在上下文瞬态异常时交由后续加载或帧循环统一上报 */
  }
}

/** 停止混合器并深度释放当前已挂载预览模型的骨骼、材质与贴图显存。 */
export function teardownPreviewModel(
  model: Object3D | undefined,
  mixer: AnimationMixer | undefined,
  clipByName: Map<string, AnimationClip>,
): void {
  mixer?.stopAllAction();
  if (model) {
    mixer?.uncacheRoot(model);
    disposeThreeSubtree(model);
  }
  clipByName.clear();
}

/** 基于支持 AbortSignal 的 fetch + parseGlbArrayBuffer 加载模型并完成接地对齐与混合器绑定。 */
export function loadAndMountPreviewModel(params: {
  readonly modelUrl: string;
  readonly scale: number;
  readonly floorOffset: number;
  readonly signal: AbortSignal;
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;
  readonly orbit: OrbitCameraBinding;
  readonly isStopped: () => boolean;
  readonly applyModelQuality: (root: Object3D) => void;
  readonly onClipsLoaded?: (clips: readonly AnimationClip[]) => void;
  readonly onFinishedNonFallback: (fallbackName: string) => void;
  readonly onLoaded: (result: PreviewLoadedGltfResult) => void;
  readonly onError: (reason: unknown) => void;
}): void {
  const isCancelled = (): boolean =>
    params.signal.aborted || params.isStopped();
  const slashIdx = params.modelUrl.lastIndexOf("/");
  const baseDir = slashIdx >= 0 ? params.modelUrl.slice(0, slashIdx + 1) : "";
  void fetch(params.modelUrl, { signal: params.signal })
    .then((response) => {
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${params.modelUrl}`);
      }
      return response.arrayBuffer();
    })
    .then((buffer) =>
      isCancelled() ? null : parseGlbArrayBuffer(buffer, baseDir),
    )
    .then((parsed) => {
      if (!parsed) return;
      if (isCancelled()) {
        disposeThreeSubtree(parsed.root);
        return;
      }
      const model = parsed.root;
      params.applyModelQuality(model);
      model.scale.setScalar(params.scale);
      params.onClipsLoaded?.(parsed.animations);
      const clipByName = new Map(
        parsed.animations.filter((c) => c.duration > 0).map((c) => [c.name, c]),
      );
      const fallbackClipName = clipByName.has("idle")
        ? "idle"
        : (clipByName.keys().next().value ?? "idle");
      let mixer: AnimationMixer | undefined;
      if (clipByName.size > 0) {
        mixer = new AnimationMixer(model);
        mixer.addEventListener("finished", () => {
          if (!isCancelled()) params.onFinishedNonFallback(fallbackClipName);
        });
      }
      model.updateMatrixWorld(true);
      const bounds = new Box3().setFromObject(model, true);
      const center = bounds.getCenter(new Vector3());
      const size = bounds.getSize(new Vector3());
      model.position.set(
        -center.x,
        -bounds.min.y + params.floorOffset,
        -center.z,
      );
      const maxDim = Math.max(size.y, size.x * 0.85, 8);
      params.orbit.fit(
        Math.max(size.y * 0.48, 2),
        (maxDim / (2 * Math.tan((params.camera.fov * Math.PI) / 360))) * 1.38,
      );
      params.scene.add(model);
      params.onLoaded({ model, mixer, clipByName, fallbackClipName });
    })
    .catch((reason) => {
      if (!isCancelled()) params.onError(reason);
    });
}

/** 在预览舞台混合器上平滑淡入播放目标动作片段。 */
export function transitionPreviewClip(
  mixer: AnimationMixer | undefined,
  clipByName: ReadonlyMap<string, AnimationClip>,
  fallbackClipName: string,
  prevAction: AnimationAction | null,
  name: string,
): AnimationAction | null {
  const clip = clipByName.get(name);
  if (!mixer || !clip) return null;
  const nextAct = mixer.clipAction(clip);
  const isIdle = name === fallbackClipName;
  nextAct.reset();
  nextAct.setLoop(isIdle ? LoopRepeat : LoopOnce, isIdle ? Infinity : 1);
  nextAct.clampWhenFinished = !isIdle;
  if (prevAction && prevAction !== nextAct) prevAction.fadeOut(0.18);
  nextAct.fadeIn(0.18).play();
  return nextAct;
}
