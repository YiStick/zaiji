/** @file @zaiji/stage3d 双分支五维模型契约、4 档画质预算、舞台 5 态与台词类型定义。 */
import type { AnimationClip, Object3D } from "three";

export {
  DEFAULT_STAGE3D_QUALITY,
  STAGE3D_HARDWARE_BASELINE,
  STAGE3D_QUALITY_PROFILES,
  STAGE3D_QUALITY_TIERS,
  getStage3DQualityProfile,
  isStage3DQualityTier,
  normalizeStage3DQuality,
  type Stage3DQualityProfile,
  type Stage3DQualityTier,
  type Stage3DRenderMode,
  type Stage3DRenderResolution,
} from "./shared/quality-tuning.ts";
export {
  STAGE3D_PERFORMANCE_METRICS,
  getStage3DPerformanceSummary,
  type Stage3DPerformanceMetrics,
  type Stage3DPipelineShare,
} from "./shared/quality-performance.ts";

/** 御灵伴随显现模式（仅阴阳师与英杰分支可用）。 */
export type TotemDisplayMode = "hidden" | "cast-only" | "companion";

/** 舞台 5 态生命周期标识。 */
export type Stage3DPreviewState =
  "ready" | "loading" | "uninstalled" | "downloading" | "error";

/** 底幕表面模式（默认纯透明融入桌面）。 */
export type StageBackdropSurface = "transparent" | "theme" | "night";

/** 式神动作背景触发模式。 */
export type StageBackdropTriggerMode = "action" | "always";

/** 动作循环播放模式。 */
export type StageLoopMode = "repeat" | "once";

/** 动作语义分类标签。 */
export type StageActionCategory = "陪伴" | "表演" | "交互" | "战斗";

/** 单条动作剪辑元数据。 */
export interface StageActionClipMeta {
  readonly id: string;
  readonly label: string;
  readonly cat: StageActionCategory;
  readonly dur: string;
  readonly playable: boolean;
  readonly fxTag?: string;
}

/** 皮肤特定动作背景配置项。 */
export interface StageBackdropOption {
  readonly id: string;
  readonly label: string;
  readonly kind: "none" | "skin";
  readonly ready: boolean;
  readonly desc: string;
  readonly triggerClips?: readonly string[];
}

/** 动作关联骨骼挂件绑定契约。 */
export interface BonePropBinding {
  readonly propId: string;
  readonly boneName: string;
  readonly triggerActions: readonly string[];
}

/** 台词气泡短句配置。 */
export interface StageVoiceLine {
  readonly action: string;
  readonly text: string;
}

/** 完整台词池条目（含内置与用户自定义）。 */
export interface StageDialogueEntry {
  readonly id: string;
  readonly text: string;
  readonly trigger: string;
  readonly label: string;
  readonly source: "builtin" | "custom";
}

/** 单套角色皮肤包配置。 */
export interface StageSkinBundle {
  readonly id: string;
  readonly name: string;
  readonly badge: string;
  readonly sizeText: string;
  readonly installed: boolean;
  readonly glbUrl?: string;
  readonly totalClipCount: number;
  readonly backdrops: readonly StageBackdropOption[];
  readonly clips: readonly StageActionClipMeta[];
}

/** 双分支角色完整资源包契约。 */
export interface StageCharacterBundle {
  readonly id: string;
  readonly branch: "shikigami" | "onmyoji";
  readonly name: string;
  readonly rarity: string;
  readonly portraitUrl?: string;
  readonly defaultTotemId?: string;
  readonly supportedTotemIds?: readonly string[];
  readonly builtinLines: readonly Omit<StageDialogueEntry, "source">[];
  readonly skins: readonly StageSkinBundle[];
}

interface StageModelCommon {
  readonly id: string;
  readonly name: string;
  readonly skinTitle: string;
  readonly glbUrl: string;
  readonly scale: number;
  readonly yaw: number;
  readonly actions: readonly string[];
  readonly propBindings?: readonly BonePropBinding[];
  readonly voiceLines?: readonly StageVoiceLine[];
}

/** 式神分支模型契约（支持动作触发专属背景）。 */
export interface ShikigamiStageModel extends StageModelCommon {
  readonly branch: "shikigami";
  readonly backdropId?: "shiranui-butterfly";
}

/** 阴阳师与英杰分支模型契约（支持御灵选择器）。 */
export interface OnmyojiStageModel extends StageModelCommon {
  readonly branch: "onmyoji";
  readonly defaultTotemId: string;
  readonly supportedTotemIds: readonly string[];
}

/** 双分支正交可区分联合模型类型。 */
export type Stage3DModelSpec = ShikigamiStageModel | OnmyojiStageModel;

/** 已加载到内存的 Three.js 场景实体载荷（每次挂载独占所有权，卸载时由舞台深度释放，严禁跨实例缓存复用同一 root）。 */
export interface Stage3DLoadedPayload {
  readonly root: Object3D;
  readonly animations: readonly AnimationClip[];
}

/** 外部注入的异步模型解码器函数签名（支持 AbortSignal 竞态取消，每次调用须产出独立未释放的 Stage3DLoadedPayload）。 */
export type Stage3DModelLoader = (
  spec: Stage3DModelSpec,
  signal: AbortSignal,
) => Promise<Stage3DLoadedPayload>;
