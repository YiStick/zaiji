/** @file 6 大标准化中性表面基调、8 枚精选种子色与 10/12 阶 OKLCH 色板编译引擎。 */
import { hexToOklch, oklchToHex } from "./oklch.ts";
import type { DesignStyleId } from "../tokens/layout-tokens.ts";

/** 6 大标准化中性表面基调标识（独立于主色种子，可跨三风格自由组合）。 */
export type NeutralSurfaceId =
  "slate" | "zinc" | "graphite" | "mist" | "washi" | "stone";

/** 单个中性表面基调的 OKLCH 色相与色度定义。 */
export interface NeutralSurfacePreset {
  /** 唯一稳定标识。 */
  readonly id: NeutralSurfaceId;
  /** 面向用户的中文名称。 */
  readonly name: string;
  /** 简短质感描述。 */
  readonly summary: string;
  /** OKLCH 色相角（0–360）。 */
  readonly hue: number;
  /** 亮色表面色度强度（极克制，避免脏灰）。 */
  readonly lightChroma: number;
  /** 暗色表面色度强度。 */
  readonly darkChroma: number;
  /** 预览圆点代表色（亮色侧）。 */
  readonly swatchLight: string;
  /** 预览圆点代表色（暗色侧）。 */
  readonly swatchDark: string;
}

/** 6 大标准化中性表面基调目录（参考 Tailwind / Linear / Vercel / Notion / 越前和纸）。 */
export const NEUTRAL_SURFACE_PRESETS: readonly NeutralSurfacePreset[] = [
  {
    id: "slate",
    name: "冷岩灰",
    summary: "科技蓝灰微调 · Linear / Tailwind Slate 现代冷静感",
    hue: 252,
    lightChroma: 0.008,
    darkChroma: 0.012,
    swatchLight: "#E2E8F0",
    swatchDark: "#1E2430",
  },
  {
    id: "zinc",
    name: "纯粹中性",
    summary: "零色偏纯灰 · Vercel / Shadcn 极致克制无彩色阶",
    hue: 260,
    lightChroma: 0.002,
    darkChroma: 0.003,
    swatchLight: "#E4E4E7",
    swatchDark: "#1C1C1F",
  },
  {
    id: "graphite",
    name: "深空石墨",
    summary: "冷峻深炭高对比 · Raycast / GitHub 精密工程质感",
    hue: 242,
    lightChroma: 0.012,
    darkChroma: 0.015,
    swatchLight: "#DCE3EE",
    swatchDark: "#171D29",
  },
  {
    id: "mist",
    name: "冷瓷银白",
    summary: "高净清冷银瓷 · 轻盈通透的现代桌面面板底色",
    hue: 220,
    lightChroma: 0.007,
    darkChroma: 0.01,
    swatchLight: "#E5EDF4",
    swatchDark: "#1B232C",
  },
  {
    id: "washi",
    name: "素宣和纸",
    summary: "越前和纸温润米白 · Hobonichi 手账清雅纸墨肌理",
    hue: 82,
    lightChroma: 0.013,
    darkChroma: 0.01,
    swatchLight: "#F3EDE1",
    swatchDark: "#24211C",
  },
  {
    id: "stone",
    name: "暖陶石韵",
    summary: "沉稳低饱和暖灰 · Notion / Tailwind Stone 久看不累",
    hue: 60,
    lightChroma: 0.008,
    darkChroma: 0.008,
    swatchLight: "#E7E5E4",
    swatchDark: "#22201E",
  },
] as const;

/** 单个快速种子基因预设定义。 */
export interface SeedColorPreset {
  readonly id: string;
  readonly name: string;
  readonly primary: string;
  readonly accent: string;
}

/** 8 枚行业标准主色种子基因（支持与 6 大中性表面任意正交组合）。 */
export const SEED_COLOR_PRESETS: readonly SeedColorPreset[] = [
  { id: "cobalt", name: "科技钴蓝", primary: "#2563EB", accent: "#0EA5E9" },
  { id: "indigo", name: "极光靛紫", primary: "#4F46E5", accent: "#818CF8" },
  { id: "cyan", name: "量子青蓝", primary: "#0284C7", accent: "#06B6D4" },
  { id: "emerald", name: "翡翠森绿", primary: "#059669", accent: "#10B981" },
  { id: "amber", name: "琥珀鎏金", primary: "#D97706", accent: "#F59E0B" },
  { id: "crimson", name: "平安朱砂", primary: "#C8322B", accent: "#E09F3E" },
  { id: "rose", name: "绯樱玫红", primary: "#E11D48", accent: "#FB7185" },
  { id: "violet", name: "暮光紫罗", primary: "#7C3AED", accent: "#A78BFA" },
] as const;

/** 校验值是否为合法中性表面标识。 */
export function isNeutralSurfaceId(value: unknown): value is NeutralSurfaceId {
  return (
    value === "slate" ||
    value === "zinc" ||
    value === "graphite" ||
    value === "mist" ||
    value === "washi" ||
    value === "stone"
  );
}

/** 按风格解析默认或覆写后的中性表面基调（现代科技→冷岩灰、极简暗色→纯粹中性、平安京手账→素宣和纸）。 */
export function resolveNeutralSurfacePreset(
  style: DesignStyleId,
  override?: NeutralSurfaceId,
): NeutralSurfacePreset {
  const defaultId: NeutralSurfaceId =
    style === "obsidian" ? "zinc" : style === "journal" ? "washi" : "slate";
  const targetId = override ?? defaultId;
  return (
    NEUTRAL_SURFACE_PRESETS.find((p) => p.id === targetId) ??
    NEUTRAL_SURFACE_PRESETS[0]!
  );
}

/** 中性色阶固定明度表（0–950 共 12 阶，对标 Tailwind / Radix 标准明度分布）。 */
const NEUTRAL_STOPS: readonly (readonly [string, number, number])[] = [
  ["0", 0.998, 0.2],
  ["50", 0.982, 0.55],
  ["100", 0.958, 0.8],
  ["200", 0.908, 0.95],
  ["300", 0.835, 1.0],
  ["400", 0.695, 0.95],
  ["500", 0.545, 0.9],
  ["600", 0.435, 0.85],
  ["700", 0.345, 0.8],
  ["800", 0.255, 0.78],
  ["900", 0.185, 0.75],
  ["950", 0.125, 0.7],
];

/** 基于指定中性表面基调生成完整的 12 阶中性色 CSS 变量（--z-neutral-0..950）。 */
export function buildNeutralScaleVars(
  preset: NeutralSurfacePreset,
  isDark: boolean,
): Readonly<Record<string, string>> {
  const baseC = isDark ? preset.darkChroma : preset.lightChroma;
  const out: Record<string, string> = {};
  for (const [step, l, cWeight] of NEUTRAL_STOPS) {
    out[`--z-neutral-${step}`] = oklchToHex(l, baseC * cWeight, preset.hue);
  }
  return out;
}

/** 品牌色阶固定明度与色度权重表（50–900 共 10 阶，对标 AntD / Tailwind / Radix）。 */
const BRAND_STOPS: readonly (readonly [string, number, number])[] = [
  ["50", 0.968, 0.18],
  ["100", 0.932, 0.34],
  ["200", 0.862, 0.56],
  ["300", 0.768, 0.78],
  ["400", 0.662, 0.94],
  ["500", 0.568, 1.0],
  ["600", 0.488, 0.98],
  ["700", 0.415, 0.9],
  ["800", 0.345, 0.78],
  ["900", 0.275, 0.65],
];

/** 基于主色种子基因生成完整的 10 阶品牌色 CSS 变量（--z-brand-50..900）。 */
export function buildBrandScaleVars(
  primaryHex: string,
): Readonly<Record<string, string>> {
  const ok = hexToOklch(primaryHex);
  const cPeak = Math.max(0.08, Math.min(0.22, ok.c));
  const out: Record<string, string> = {};
  for (const [step, l, cWeight] of BRAND_STOPS) {
    out[`--z-brand-${step}`] = oklchToHex(l, cPeak * cWeight, ok.h);
  }
  return out;
}
