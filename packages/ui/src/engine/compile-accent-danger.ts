/** @file 点缀色、实底危险按钮、安全渐变与角色 CSS 变量字典装配模块。 */
import type { CalibratedBrandRole } from "./compile-roles.ts";
import {
  WCAG_CONTRAST_GUARDRAILS,
  ensureContrastAgainstAll,
  ensureSolidButtonPair,
} from "./contrast.ts";
import { hexToOklch, hexToRgbTriplet, mixOklab, oklchToHex } from "./oklch.ts";

/** 经过明暗双模与实底/软底双重校验的第二强调角色组（Accent Role）。 */
export interface CalibratedAccentRole {
  /** 实底点缀色（同时用于图表、装饰线与实底点缀胶囊背景）。 */
  readonly solid: string;
  /** 点缀文本色（在画布、卡片、侧栏、凹槽与点缀软底上均 ≥ 4.65:1）。 */
  readonly fg: string;
  /** 点缀柔彩软底。 */
  readonly softBg: string;
  /** 点缀柔彩边框。 */
  readonly softBorder: string;
  /** 实底点缀按钮/胶囊背景色（与 solid 同色，满足与 btnFg ≥ 4.65:1）。 */
  readonly btnBg: string;
  /** 实底点缀按钮/胶囊自动适配高对比前景色（纯白或深墨色）。 */
  readonly btnFg: string;
}

/** 经 WCAG 校验的实底危险操作按钮角色组。 */
export interface CalibratedDangerButtonRole {
  /** 实底危险按钮默认背景色。 */
  readonly bg: string;
  /** 实底危险按钮悬停背景色。 */
  readonly hover: string;
  /** 实底危险按钮前景色。 */
  readonly fg: string;
}

/**
 * 为明/暗双模编译同时通过实底胶囊配对与软底文本校验的点缀色角色组。
 * @param accentHex 配方点缀色种子。
 * @param bgSurface 卡片表面色。
 * @param baseSurfaces 需同时满足对比度的全部表面列表。
 * @param isDark 是否暗色风格。
 * @returns 完整点缀色角色组。
 */
export function calibrateAccentRole(
  accentHex: string,
  bgSurface: string,
  baseSurfaces: readonly string[],
  isDark: boolean,
): CalibratedAccentRole {
  const ok = hexToOklch(accentHex);
  const rawSolid = isDark
    ? oklchToHex(
        Math.max(0.7, Math.min(0.82, ok.l < 0.6 ? ok.l + 0.22 : ok.l)),
        Math.max(0.08, Math.min(0.17, ok.c)),
        ok.h,
      )
    : oklchToHex(
        Math.max(0.52, Math.min(0.68, ok.l)),
        Math.max(0.08, Math.min(0.18, ok.c)),
        ok.h,
      );
  const solidPair = ensureSolidButtonPair(
    rawSolid,
    WCAG_CONTRAST_GUARDRAILS.onBrandButton,
    false,
    "#10141E",
  );
  const softBg = mixOklab(solidPair.bg, bgSurface, isDark ? 0.16 : 0.11);
  const softBorder = mixOklab(solidPair.bg, bgSurface, isDark ? 0.42 : 0.36);
  const fg = ensureContrastAgainstAll(
    solidPair.bg,
    [...baseSurfaces, softBg],
    WCAG_CONTRAST_GUARDRAILS.accentText,
    isDark ? "lighter" : "darker",
  );
  return {
    solid: solidPair.bg,
    fg,
    softBg,
    softBorder,
    btnBg: solidPair.bg,
    btnFg: solidPair.fg,
  };
}

/**
 * 返回经 WCAG ≥ 4.65:1 校验的实底危险按钮前景与背景配对（明暗双模均使用深绯红底配纯白字）。
 * @param isDark 是否暗色风格。
 * @returns 实底危险按钮角色组。
 */
export function calibrateDangerButtonRole(
  isDark: boolean,
): CalibratedDangerButtonRole {
  if (isDark) {
    return { bg: "#C42939", hover: "#AA202F", fg: "#FFFFFF" };
  }
  return { bg: "#B82635", hover: "#9E1F2D", fg: "#FFFFFF" };
}

/**
 * 构建双停点均满足纯白字 ≥ 4.65:1 对比度的安全品牌渐变背景。
 * @param brandBtnBg 已通过纯白字校验的起点实底主色。
 * @param endMixSeed 渐变尾端混色种子（如点缀色或提亮主色）。
 * @param angleDeg 渐变角度。
 * @param mixWeight 起点色占比（0..1）。
 * @returns CSS linear-gradient 表达式。
 */
export function buildSafeBrandGradient(
  brandBtnBg: string,
  endMixSeed: string,
  angleDeg: number,
  mixWeight: number,
): string {
  const endStop = ensureContrastAgainstAll(
    mixOklab(brandBtnBg, endMixSeed, mixWeight),
    ["#FFFFFF"],
    WCAG_CONTRAST_GUARDRAILS.onBrandButton,
    "darker",
  );
  return `linear-gradient(${angleDeg}deg, ${brandBtnBg} 0%, ${endStop} 100%)`;
}

/**
 * 将已校准的品牌、点缀与实底危险按钮角色组装配为统一的 CSS 变量字典子集。
 * @param brand 校准后的品牌主色与主按钮角色。
 * @param accent 校准后的点缀色角色。
 * @param danger 校准后的实底危险按钮角色。
 * @param gradient 已校准双停点的品牌渐变表达式。
 * @param glowPercent 品牌光晕透明度百分比（如 22 / 19 / 26）。
 * @returns 角色令牌 CSS 变量字典。
 */
export function buildCalibratedRoleVars(
  brand: CalibratedBrandRole,
  accent: CalibratedAccentRole,
  danger: CalibratedDangerButtonRole,
  gradient: string,
  glowPercent: number,
): Readonly<Record<string, string>> {
  const brandRgb = hexToRgbTriplet(brand.primary);
  return {
    "--z-bg-hover": brand.bgHover,
    "--z-bg-active": brand.bgActive,
    "--z-text-on-brand": brand.btnFg,
    "--z-btn-primary-fg": brand.btnFg,
    "--z-brand-primary": brand.primary,
    "--z-brand-btn-bg": brand.btnBg,
    "--z-brand-btn-hover": brand.btnHover,
    "--z-brand-btn-active": brand.btnActive,
    "--z-brand-accent": accent.solid,
    "--z-brand-rgb": brandRgb,
    "--z-brand-gradient": gradient,
    "--z-brand-line": `linear-gradient(90deg, ${brand.primary} 0%, ${accent.solid} 100%)`,
    "--z-brand-soft-bg": brand.softBg,
    "--z-brand-soft-hover": brand.softHover,
    "--z-brand-soft-border": brand.softBorder,
    "--z-brand-glow": `rgb(${brandRgb} / ${glowPercent}%)`,
    "--z-accent-fg": accent.fg,
    "--z-accent-solid": accent.solid,
    "--z-accent-btn-bg": accent.btnBg,
    "--z-accent-btn-fg": accent.btnFg,
    "--z-accent-soft-bg": accent.softBg,
    "--z-accent-soft-border": accent.softBorder,
    "--z-btn-secondary-hover": brand.bgHover,
    "--z-danger-btn-bg": danger.bg,
    "--z-danger-btn-fg": danger.fg,
    "--z-btn-danger-hover": danger.hover,
  };
}
