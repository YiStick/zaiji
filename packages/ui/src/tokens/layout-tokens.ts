/** @file @zaiji/ui 间距刻度、4 档等差密度、4 档同心圆角与 4 类页面骨架令牌定义。 */

/** 三大核心设计风格标识（现代科技风 / 极简暗色风 / 平安京手账）。 */
export type DesignStyleId = "glass" | "obsidian" | "journal";

/** 已废弃旧版风格标识，仅用于存储与 URL 自动兼容迁移。 */
export type LegacyDesignStyleId = "zen" | "vault";

/**
 * 将外部或历史持久化中的设计风格值归一化为最新有效 DesignStyleId。
 * 旧值 zen 自动迁移至 glass，vault 自动迁移至 obsidian，其余未知值安全回退至 glass。
 * @param raw 待解析的原始风格值。
 * @returns 归一化后的合法设计风格标识。
 */
export function normalizeDesignStyleId(raw: unknown): DesignStyleId {
  if (raw === "glass" || raw === "zen") return "glass";
  if (raw === "obsidian" || raw === "vault") return "obsidian";
  if (raw === "journal") return "journal";
  return "glass";
}

/** 四档等差间距密度标识。 */
export type DensityMode = "dense" | "compact" | "comfortable" | "spacious";

/** 四档外大内小同心圆角标识（auto 表示跟随当前风格默认圆角）。 */
export type RadiusMode = "auto" | "sharp" | "medium" | "soft" | "round";

/** 实际落地的四档几何圆角预设标识。 */
export type ResolvedRadiusPreset = Exclude<RadiusMode, "auto">;

/** 全站四类标准页面骨架类型。 */
export type PageSkeletonKind = "dashboard" | "catalog" | "studio" | "utility";

/** 8 级 4px 基准间距刻度表（单位 px）。 */
export const SPACE_SCALE_PX = {
  space1: 4,
  space2: 8,
  space3: 12,
  space4: 16,
  space5: 20,
  space6: 24,
  space7: 32,
  space8: 40,
} as const;

/** 单档密度对应的页边距、区块间距、主卡与内凹槽内边距（单位 px）。 */
export interface DensityTokenSpec {
  readonly padPageXWide: number;
  readonly padPageXNarrow: number;
  readonly gapSection: number;
  readonly padCard: number;
  readonly padRecessed: number;
  readonly gapGrid: number;
  readonly gapForm: number;
}

/** 四档等差密度预设参数表（严格满足 L0 >= 区块 >= L2 >= L1 外松内紧定律）。 */
export const DENSITY_PRESETS: Readonly<Record<DensityMode, DensityTokenSpec>> =
  {
    dense: {
      padPageXWide: 16,
      padPageXNarrow: 10,
      gapSection: 12,
      padCard: 12,
      padRecessed: 8,
      gapGrid: 8,
      gapForm: 8,
    },
    compact: {
      padPageXWide: 24,
      padPageXNarrow: 12,
      gapSection: 16,
      padCard: 16,
      padRecessed: 10,
      gapGrid: 12,
      gapForm: 10,
    },
    comfortable: {
      padPageXWide: 32,
      padPageXNarrow: 16,
      gapSection: 20,
      padCard: 20,
      padRecessed: 14,
      gapGrid: 16,
      gapForm: 14,
    },
    spacious: {
      padPageXWide: 40,
      padPageXNarrow: 20,
      gapSection: 28,
      padCard: 24,
      padRecessed: 16,
      gapGrid: 20,
      gapForm: 16,
    },
  } as const;

/** 单档同心圆角预设参数（单位 px）。 */
export interface RadiusTokenSpec {
  readonly card: number;
  readonly recessed: number;
  readonly control: number;
  readonly pill: number;
}

/** 四档同心圆角几何参数表。 */
export const RADIUS_PRESETS: Readonly<
  Record<ResolvedRadiusPreset, RadiusTokenSpec>
> = {
  sharp: { card: 6, recessed: 4, control: 4, pill: 4 },
  medium: { card: 12, recessed: 9, control: 8, pill: 999 },
  soft: { card: 16, recessed: 12, control: 10, pill: 999 },
  round: { card: 22, recessed: 16, control: 14, pill: 999 },
} as const;

/** 根据设计风格与用户圆角偏好解析生效圆角档位（现代科技/极简暗色默认 medium，平安京手账默认 soft）。 */
export function resolveRadiusPreset(
  style: DesignStyleId,
  radius: RadiusMode = "auto",
): ResolvedRadiusPreset {
  if (radius !== "auto") return radius;
  return normalizeDesignStyleId(style) === "journal" ? "soft" : "medium";
}

/** 四类页面骨架的最大宽度与默认推荐密度。 */
export const PAGE_SKELETON_SPECS: Readonly<
  Record<
    PageSkeletonKind,
    { readonly maxWidthPx: number; readonly defaultDensity: DensityMode }
  >
> = {
  dashboard: { maxWidthPx: 1440, defaultDensity: "comfortable" },
  catalog: { maxWidthPx: 1500, defaultDensity: "comfortable" },
  studio: { maxWidthPx: 1560, defaultDensity: "compact" },
  utility: { maxWidthPx: 1120, defaultDensity: "comfortable" },
} as const;
