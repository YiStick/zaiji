/** @file 舞台视口与统一预览控制器的共享接口类型定义。 */
import type { AnimationClip, PerspectiveCamera, Scene } from "three";
import type { Stage3DQualityTier } from "../core/quality-profiles.ts";
import type { StageLoopMode } from "../types.ts";

/** 运行时视口动态参数快照。 */
export interface ViewportDynamicState {
  readonly activeAction: string;
  readonly loopMode: StageLoopMode;
  readonly autoRotate: boolean;
  readonly particlesEnabled: boolean;
  readonly wireframe: boolean;
  readonly backdropOpacity: number;
  readonly totemVisible: boolean;
  readonly paused: boolean;
}

/** 满足舞台渲染循环所需的最小渲染器契约（默认由 WebGLRenderer 实现）。 */
export interface StageWebGLRendererLike {
  outputColorSpace: string;
  toneMapping: number;
  shadowMap?: { enabled: boolean; type?: number };
  capabilities?: { getMaxAnisotropy: () => number };
  setClearColor: (color: number, alpha: number) => void;
  setPixelRatio: (value: number) => void;
  setSize: (width: number, height: number, updateStyle?: boolean) => void;
  render: (scene: Scene, camera: PerspectiveCamera) => void;
  dispose: () => void;
  forceContextLoss?: () => void;
}

/** 已挂载的 Three.js 舞台实例控制柄（支持运行期零重建热切 4 档画质）。 */
export interface MountedViewportHandle {
  readonly syncState: (next: ViewportDynamicState) => void;
  readonly setQuality: (next: Stage3DQualityTier) => void;
  readonly resetCamera: () => void;
  readonly dispose: () => void;
}

/** 统一单模型 3D 交互预览舞台配置项。 */
export interface StagePreviewOptions {
  readonly modelUrl: string;
  readonly scale?: number;
  readonly yaw?: number;
  readonly floorOffset?: number;
  readonly quality?: Stage3DQualityTier;
  readonly onReady?: () => void;
  readonly onError?: (reason: string) => void;
  readonly onActionChange?: (actionName: string) => void;
  readonly onClipsLoaded?: (clips: readonly AnimationClip[]) => void;
}

/** 统一单模型 3D 交互预览舞台控制器。 */
export interface StagePreviewStage {
  readonly playAction: (clipName: string) => boolean;
  readonly setQuality: (next: Stage3DQualityTier) => void;
  readonly resetView: () => void;
  readonly dispose: () => void;
}
