/** @file @zaiji/stage3d/core 零 React 纯 Three.js 渲染内核公开出口（供独立桌宠窗与舞台共用）。 */
export {
  DEFAULT_STAGE3D_QUALITY,
  STAGE3D_HARDWARE_BASELINE,
  STAGE3D_QUALITY_PROFILES,
  STAGE3D_QUALITY_TIERS,
  type Stage3DQualityProfile,
  type Stage3DQualityTier,
  type Stage3DRenderMode,
  type Stage3DRenderResolution,
} from "./quality-profiles.ts";
export {
  getStage3DQualityProfile,
  isStage3DQualityTier,
  normalizeStage3DQuality,
  resolveStage3DPixelRatio,
  resolveStagePreferredPixelRatio,
  resolveStageRenderResolution,
} from "./quality-resolution.ts";
export {
  STAGE3D_PERFORMANCE_METRICS,
  getStage3DPerformanceSummary,
  type Stage3DPerformanceMetrics,
  type Stage3DPipelineShare,
} from "../shared/quality-performance.ts";
export { createStageFrameLoop, type StageFrameLoop } from "./frame-loop.ts";
export {
  STAGE3D_IDLE_DOWNCLOCK_MS,
  createStagePowerTracker,
  resolveEffectiveStageFps,
  resolveStageActiveFps,
  resolveStageIdleFps,
  type StagePowerTracker,
} from "./power-mode.ts";
export {
  createStageSurfaceBlit,
  type StageSurfaceBlit,
} from "./render-blit.ts";
export {
  createStageRenderSurface,
  type StageRenderSurface,
  type StageRenderSurfaceState,
} from "./render-surface.ts";
export {
  applyStageModelQuality,
  createStageWebGLRenderer,
  readStageMaterialQuality,
  warmStageTextures,
  watchDevicePixelRatio,
  type StageMaterialQuality,
  type StageWebGLRendererOptions,
} from "./material-quality.ts";
export {
  releaseRendererContext,
  type ReleasableWebGLRenderer,
} from "./release-context.ts";
export {
  DISPOSED_ROOT_MARK,
  disposeMaterialDeep,
  disposeThreeSubtree,
  isDisposedThreeRoot,
  type DisposeStats,
} from "../shared/dispose-three.ts";
