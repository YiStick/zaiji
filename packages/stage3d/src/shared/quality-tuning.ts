/** @file 4 档画质预设与材质调优兼容出口（单一真源位于 src/core/）。 */
export {
  DEFAULT_STAGE3D_QUALITY,
  STAGE3D_HARDWARE_BASELINE,
  STAGE3D_QUALITY_PROFILES,
  STAGE3D_QUALITY_TIERS,
  type Stage3DQualityProfile,
  type Stage3DQualityTier,
  type Stage3DRenderMode,
  type Stage3DRenderResolution,
} from "../core/quality-profiles.ts";
export {
  getStage3DQualityProfile,
  isStage3DQualityTier,
  normalizeStage3DQuality,
  resolveStage3DPixelRatio,
  resolveStagePreferredPixelRatio,
  resolveStageRenderResolution,
} from "../core/quality-resolution.ts";
export {
  applyStageModelQuality,
  readStageMaterialQuality,
  type StageMaterialQuality,
} from "../core/material-quality.ts";
