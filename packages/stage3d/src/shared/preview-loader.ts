/** @file 单模型 3D 预览舞台 GLTF 异步加载、包围盒落地居中对齐与相机取景辅助。 */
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
import { disposeThreeSubtree } from "./dispose-three.ts";
import type { OrbitCameraBinding } from "./viewport-orbit.ts";
import type { StagePreviewStage } from "./viewport-types.ts";

/** WebGL 初始化失败时返回的安全空操作预览控制柄。 */
export const NOOP_PREVIEW_STAGE: StagePreviewStage = {
  playAction: () => false,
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

/** 异步加载 GLTF 并完成缩放、接地对齐、轨道相机拟合与默认动画混合器绑定。 */
export function loadAndMountPreviewModel(params: {
  readonly modelUrl: string;
  readonly scale: number;
  readonly floorOffset: number;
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
  void import("three/addons/loaders/GLTFLoader.js")
    .then(({ GLTFLoader }) => new GLTFLoader().loadAsync(params.modelUrl))
    .then((gltf) => {
      if (params.isStopped()) {
        disposeThreeSubtree(gltf.scene);
        return;
      }
      const model = gltf.scene;
      params.applyModelQuality(model);
      model.scale.setScalar(params.scale);
      params.onClipsLoaded?.(gltf.animations);

      const clipByName = new Map(
        gltf.animations.filter((c) => c.duration > 0).map((c) => [c.name, c]),
      );
      const fallbackClipName = clipByName.has("idle")
        ? "idle"
        : (clipByName.keys().next().value ?? "idle");

      let mixer: AnimationMixer | undefined;
      if (clipByName.size > 0) {
        mixer = new AnimationMixer(model);
        mixer.addEventListener("finished", () => {
          if (!params.isStopped()) {
            params.onFinishedNonFallback(fallbackClipName);
          }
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
      if (!params.isStopped()) params.onError(reason);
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
