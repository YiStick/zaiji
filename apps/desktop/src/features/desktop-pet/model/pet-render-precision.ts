/** @file 桌崽 4 档 3D 渲染精度单一真源适配（直接复用 @zaiji/stage3d/core，无损兼容旧 low/medium 存档）。 */
import {
  DEFAULT_STAGE3D_QUALITY,
  STAGE3D_QUALITY_PROFILES,
  STAGE3D_QUALITY_TIERS,
  isStage3DQualityTier,
  normalizeStage3DQuality,
  resolveStagePreferredPixelRatio,
  type Stage3DQualityProfile,
  type Stage3DQualityTier,
} from '@zaiji/stage3d/core';

/** 桌崽渲染精度统一 4 档标识：节能（eco）/ 均衡（balanced · 默认）/ 超清（high）/ 极致（ultra）。 */
export type PetRenderPrecision = Stage3DQualityTier;

/** 新装与无效配置回退使用的默认渲染精度档位。 */
export const DEFAULT_PET_RENDER_PRECISION: PetRenderPrecision = DEFAULT_STAGE3D_QUALITY;

/** 界面与校验使用的统一 4 档有序列表。 */
export const PET_RENDER_PRECISION_TIERS: readonly PetRenderPrecision[] = STAGE3D_QUALITY_TIERS;

/** 单个渲染精度档位在桌宠场景下的预算、采样与帧率视图。 */
export interface PetRenderPrecisionProfile {
  readonly id: PetRenderPrecision;
  readonly label: string;
  readonly subtitle: string;
  readonly pixelBudget: number;
  readonly maxSamples: number;
  readonly maxAnisotropy: number;
  readonly fps: number;
  readonly idleFps: number;
  readonly previewPixelRatioCap: number;
}

function toDesktopProfile(src: Stage3DQualityProfile): PetRenderPrecisionProfile {
  return {
    id: src.id,
    label: src.compactLabel,
    subtitle: src.shortLabel,
    pixelBudget: src.desktopPixelBudget,
    maxSamples: src.maxSamples,
    maxAnisotropy: src.anisotropy,
    fps: src.desktopFps,
    idleFps: src.idleFps,
    previewPixelRatioCap: src.previewPixelRatioCap,
  };
}

/** 统一 4 档桌宠渲染参数表（派生自 @zaiji/stage3d/core 单一真源）。 */
export const PET_RENDER_PRECISION_PROFILES: Readonly<
  Record<PetRenderPrecision, PetRenderPrecisionProfile>
> = {
  eco: toDesktopProfile(STAGE3D_QUALITY_PROFILES.eco),
  balanced: toDesktopProfile(STAGE3D_QUALITY_PROFILES.balanced),
  high: toDesktopProfile(STAGE3D_QUALITY_PROFILES.high),
  ultra: toDesktopProfile(STAGE3D_QUALITY_PROFILES.ultra),
};

/** 判断未知输入是否为合法的 4 档渲染精度值。 */
export function isPetRenderPrecision(value: unknown): value is PetRenderPrecision {
  return isStage3DQualityTier(value);
}

/** 校验并规范化未知精度值，旧版 low/medium 自动无损映射为 eco/balanced，非法值回退 balanced。 */
export function normalizePetRenderPrecision(value: unknown): PetRenderPrecision {
  return normalizeStage3DQuality(value);
}

/** 读取指定精度档位对应的桌宠渲染参数，非法值回退至 balanced。 */
export function getPetRenderPrecisionProfile(
  precision: PetRenderPrecision = DEFAULT_PET_RENDER_PRECISION,
): PetRenderPrecisionProfile {
  return PET_RENDER_PRECISION_PROFILES[normalizeStage3DQuality(precision)];
}

/** 根据系统 DPI 与目标档位计算期望内部像素比。 */
export function resolvePreferredPixelRatio(
  deviceRatio: number,
  precision: PetRenderPrecision = DEFAULT_PET_RENDER_PRECISION,
): number {
  return resolveStagePreferredPixelRatio(deviceRatio, normalizeStage3DQuality(precision));
}

/** 计算图鉴预览在当前档位下的有效像素比上限。 */
export function resolvePreviewPixelRatio(
  deviceRatio: number,
  precision: PetRenderPrecision = DEFAULT_PET_RENDER_PRECISION,
): number {
  const device = Number.isFinite(deviceRatio) && deviceRatio > 0 ? deviceRatio : 1;
  const cap = getPetRenderPrecisionProfile(precision).previewPixelRatioCap;
  return Math.min(device, cap);
}
