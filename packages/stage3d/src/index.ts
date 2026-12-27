/** @file @zaiji/stage3d 双分支五维 Three.js 3D 舞台引擎按需懒加载公开出口。 */
import { LOGGER_PACKAGE_ID } from "@zaiji/logger";
import { UI_PACKAGE_ID } from "@zaiji/ui";

/** 3D 舞台引擎子包稳定标识。 */
export const STAGE3D_PACKAGE_ID = "@zaiji/stage3d" as const;

/** 上游运行时子包标识元组，用于核对单向依赖链路。 */
export const STAGE3D_UPSTREAMS = [LOGGER_PACKAGE_ID, UI_PACKAGE_ID] as const;

export {
  DEFAULT_STAGE3D_QUALITY,
  STAGE3D_HARDWARE_BASELINE,
  STAGE3D_PERFORMANCE_METRICS,
  STAGE3D_QUALITY_PROFILES,
  STAGE3D_QUALITY_TIERS,
  getStage3DPerformanceSummary,
  getStage3DQualityProfile,
  isStage3DQualityTier,
  normalizeStage3DQuality,
  type BonePropBinding,
  type OnmyojiStageModel,
  type ShikigamiStageModel,
  type Stage3DLoadedPayload,
  type Stage3DModelLoader,
  type Stage3DModelSpec,
  type Stage3DPerformanceMetrics,
  type Stage3DPipelineShare,
  type Stage3DPreviewState,
  type Stage3DQualityProfile,
  type Stage3DQualityTier,
  type Stage3DRenderMode,
  type Stage3DRenderResolution,
  type StageActionCategory,
  type StageActionClipMeta,
  type StageBackdropOption,
  type StageBackdropSurface,
  type StageBackdropTriggerMode,
  type StageCharacterBundle,
  type StageDialogueEntry,
  type StageLoopMode,
  type StageSkinBundle,
  type StageVoiceLine,
  type TotemDisplayMode,
} from "./types.ts";
export {
  STAGE3D_IDLE_DOWNCLOCK_MS,
  applyStageModelQuality,
  createStageFrameLoop,
  createStagePowerTracker,
  createStageRenderSurface,
  createStageSurfaceBlit,
  createStageWebGLRenderer,
  readStageMaterialQuality,
  resolveEffectiveStageFps,
  resolveStage3DPixelRatio,
  releaseRendererContext,
  resolveStageActiveFps,
  resolveStageIdleFps,
  resolveStagePreferredPixelRatio,
  resolveStageRenderResolution,
  warmStageTextures,
  watchDevicePixelRatio,
  type ReleasableWebGLRenderer,
  type StageFrameLoop,
  type StageMaterialQuality,
  type StagePowerTracker,
  type StageRenderSurface,
  type StageRenderSurfaceState,
  type StageSurfaceBlit,
  type StageWebGLRendererOptions,
} from "./core/index.ts";
export {
  createStagePreviewStage,
  type StagePreviewModelInput,
  type StagePreviewOptions,
  type StagePreviewStage,
} from "./shared/preview-controller.ts";
export {
  useStage3DModel,
  type Stage3DLoadStatus,
  type Stage3DModelState,
} from "./useStage3DModel.ts";
export {
  createFetchGlbLoader,
  parseGlbArrayBuffer,
} from "./shared/glb-loader.ts";
export {
  createStageSceneDecor,
  type StageSceneDecorController,
} from "./shared/stage-effects.ts";
export {
  Stage3DSpeechBubble,
  type Stage3DSpeechBubbleProps,
} from "./shared/Stage3DSpeechBubble.tsx";
export {
  Stage3DStateOverlay,
  type Stage3DStateOverlayProps,
} from "./shared/Stage3DStateOverlay.tsx";
export {
  Stage3DSkinSelector,
  type Stage3DSkinSelectorProps,
} from "./shared/Stage3DSkinSelector.tsx";
export {
  Stage3DActionPanel,
  type Stage3DActionPanelProps,
} from "./shared/Stage3DActionPanel.tsx";
export {
  Stage3DDialoguePanel,
  type Stage3DDialoguePanelProps,
} from "./shared/Stage3DDialoguePanel.tsx";
export {
  Stage3DViewport,
  type Stage3DViewportProps,
} from "./shared/Stage3DViewport.tsx";
export { syncActionPropsOnBones } from "./shared/action-props.ts";
export {
  DISPOSED_ROOT_MARK,
  disposeMaterialDeep,
  disposeThreeSubtree,
  isDisposedThreeRoot,
  type DisposeStats,
} from "./shared/dispose-three.ts";
export {
  SHIKIGAMI_CHARACTER_BUNDLES,
  SHIKIGAMI_STAGE_MODELS,
  SHIRANUI_DANCE_ACTIONS,
  computeShiranuiBackdropOpacity,
} from "./shikigami/shiranui-backdrop.ts";
export {
  Stage3DShikigamiPicker,
  type Stage3DShikigamiPickerProps,
} from "./shikigami/Stage3DShikigamiPicker.tsx";
export {
  Stage3DBackdropSelector,
  type Stage3DBackdropSelectorProps,
} from "./shikigami/Stage3DBackdropSelector.tsx";
export {
  ONMYOJI_CHARACTER_BUNDLES,
  ONMYOJI_STAGE_MODELS,
  ONMYOJI_TOTEMS,
  resolveTotemVisibility,
  type OnmyojiTotemMeta,
} from "./onmyoji/totem-registry.ts";
export {
  Stage3DOnmyojiPicker,
  type Stage3DOnmyojiPickerProps,
} from "./onmyoji/Stage3DOnmyojiPicker.tsx";
export {
  Stage3DTotemSelector,
  type Stage3DTotemSelectorProps,
} from "./onmyoji/Stage3DTotemSelector.tsx";
export {
  Stage3DCharacterPicker,
  type Stage3DCharacterPickerProps,
} from "./Stage3DCharacterPicker.tsx";
export { Stage3DStudio, type Stage3DStudioProps } from "./Stage3DStudio.tsx";
