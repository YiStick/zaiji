/** @file 4 档画质校验、旧 3 档（low/medium/high）无损归一化与分辨率像素预算计算。 */
import {
  DEFAULT_STAGE3D_QUALITY,
  STAGE3D_QUALITY_PROFILES,
  type Stage3DQualityProfile,
  type Stage3DQualityTier,
  type Stage3DRenderMode,
  type Stage3DRenderResolution,
} from "./quality-profiles.ts";

/** 判断未知值是否为合法的 4 档画质标识。 */
export function isStage3DQualityTier(
  value: unknown,
): value is Stage3DQualityTier {
  return (
    value === "eco" ||
    value === "balanced" ||
    value === "high" ||
    value === "ultra"
  );
}

/** 将运行期输入与历史 3 档配置（low/medium/high）无损归一化为统一 4 档标识。 */
export function normalizeStage3DQuality(value: unknown): Stage3DQualityTier {
  if (isStage3DQualityTier(value)) return value;
  if (value === "low") return "eco";
  if (value === "medium") return "balanced";
  return DEFAULT_STAGE3D_QUALITY;
}

/** 读取指定档位的完整参数，非法值自动回退至 balanced。 */
export function getStage3DQualityProfile(
  tier: unknown = DEFAULT_STAGE3D_QUALITY,
): Stage3DQualityProfile {
  return STAGE3D_QUALITY_PROFILES[normalizeStage3DQuality(tier)];
}

/** 按系统 DPI 与画质档位计算理想内部像素比（尚未受像素预算与显卡边长上限裁剪）。 */
export function resolveStagePreferredPixelRatio(
  deviceDpr: number,
  tier: Stage3DQualityTier = DEFAULT_STAGE3D_QUALITY,
): number {
  const safeDpr = Number.isFinite(deviceDpr) && deviceDpr > 0 ? deviceDpr : 1;
  const profile = getStage3DQualityProfile(tier);
  if (profile.id === "eco") return 1;
  if (profile.id === "balanced") {
    return Math.min(
      profile.maxPixelRatio,
      Math.max(profile.minPixelRatio, safeDpr),
    );
  }
  const scale = profile.id === "ultra" ? 2 : 1.5;
  return Math.min(
    profile.maxPixelRatio,
    Math.max(profile.minPixelRatio, safeDpr * scale),
  );
}

/** 计算受档位上限、像素总预算与 GPU 最大纹理边长三重约束的内部绘制像素比。 */
export function resolveStage3DPixelRatio(
  width: number,
  height: number,
  deviceDpr: number,
  profileOrTier:
    Stage3DQualityProfile | Stage3DQualityTier = DEFAULT_STAGE3D_QUALITY,
  mode: Stage3DRenderMode = "stage",
  maxTextureSize = 8192,
): number {
  const profile =
    typeof profileOrTier === "string"
      ? getStage3DQualityProfile(profileOrTier)
      : profileOrTier;
  const preferred = resolveStagePreferredPixelRatio(deviceDpr, profile.id);
  const w = Math.max(1, width);
  const h = Math.max(1, height);
  const budget =
    mode === "desktop" ? profile.desktopPixelBudget : profile.pixelBudget;
  const budgetCap = Math.sqrt(budget / (w * h));
  const sizeCap = Math.min(
    Math.max(1, maxTextureSize) / w,
    Math.max(1, maxTextureSize) / h,
  );
  const raw = Math.min(preferred, budgetCap, sizeCap);
  return mode === "stage" ? Number(Math.max(1, raw).toFixed(2)) : raw;
}

/** 计算分辨率预算与点精灵校正倍率（确保画质切换后微光粒子视觉尺寸稳定）。 */
export function resolveStageRenderResolution(
  deviceRatio: number,
  width: number,
  height: number,
  maxTextureSize = 8192,
  tier: Stage3DQualityTier = DEFAULT_STAGE3D_QUALITY,
  mode: Stage3DRenderMode = "desktop",
): Stage3DRenderResolution {
  const device =
    Number.isFinite(deviceRatio) && deviceRatio > 0 ? deviceRatio : 1;
  const pixelRatio = resolveStage3DPixelRatio(
    width,
    height,
    device,
    tier,
    mode,
    maxTextureSize,
  );
  return { pixelRatio, particleScale: pixelRatio / Math.min(device, 1.5) };
}
