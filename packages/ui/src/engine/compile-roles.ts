/** @file 品牌主色、软底与实底主操作按钮的 WCAG 2.1 迭代收敛校准模块。 */
import { buildBrandButtonStates } from "./compile-shared.ts";
import {
  WCAG_CONTRAST_GUARDRAILS,
  ensureContrastAgainstAll,
  ensureSolidButtonPair,
} from "./contrast.ts";
import { hexToOklch, mixOklab, oklchToHex } from "./oklch.ts";

/** 经过多表面与软底收敛校验后的品牌主色与按钮角色组。 */
export interface CalibratedBrandRole {
  /** 品牌主色文本/图标色（在所有表面与品牌软底上均 ≥ 4.65:1）。 */
  readonly primary: string;
  /** 实底主操作按钮背景色（与 btnFg 对比度 ≥ 4.65:1）。 */
  readonly btnBg: string;
  /** 实底主操作按钮前景色。 */
  readonly btnFg: string;
  /** 主操作按钮悬停背景色。 */
  readonly btnHover: string;
  /** 主操作按钮按压背景色。 */
  readonly btnActive: string;
  /** 品牌柔彩软底（Chip / Tab / Nav / ChoiceMenu 激活态底色）。 */
  readonly softBg: string;
  /** 品牌柔彩软底悬停色。 */
  readonly softHover: string;
  /** 品牌柔彩软底描边色。 */
  readonly softBorder: string;
  /** 通用行/项悬浮底色。 */
  readonly bgHover: string;
  /** 通用行/项按压底色。 */
  readonly bgActive: string;
}

/**
 * 迭代收敛亮色模式（glass / journal）品牌主色、软底与主操作按钮，保证主色落在自身软底与所有表面上均 ≥ 4.65:1。
 * @param primary 配方主色种子。
 * @param bgSurface 卡片表面色。
 * @param baseSurfaces 需同时满足对比度的画布/侧栏/凹槽/卡片背景列表。
 * @param softWeight 品牌软底混入权重。
 * @param softHoverWeight 品牌软底悬停混入权重。
 * @returns 收敛后的品牌主色与按钮角色组。
 */
export function calibrateLightBrandRole(
  primary: string,
  bgSurface: string,
  baseSurfaces: readonly string[],
  softWeight: number,
  softHoverWeight: number,
): CalibratedBrandRole {
  const minRatio = WCAG_CONTRAST_GUARDRAILS.brandText;
  let candidate = ensureContrastAgainstAll(
    primary,
    ["#FFFFFF", ...baseSurfaces],
    minRatio,
    "darker",
  );
  let softBg = mixOklab(candidate, bgSurface, softWeight);
  let softHover = mixOklab(candidate, bgSurface, softHoverWeight);
  let bgHover = mixOklab(candidate, bgSurface, 0.065);
  let bgActive = mixOklab(candidate, bgSurface, 0.125);

  for (let pass = 0; pass < 3; pass += 1) {
    candidate = ensureContrastAgainstAll(
      candidate,
      ["#FFFFFF", ...baseSurfaces, softBg, softHover, bgHover, bgActive],
      minRatio,
      "darker",
    );
    softBg = mixOklab(candidate, bgSurface, softWeight);
    softHover = mixOklab(candidate, bgSurface, softHoverWeight);
    bgHover = mixOklab(candidate, bgSurface, 0.065);
    bgActive = mixOklab(candidate, bgSurface, 0.125);
  }
  const primarySafe = ensureContrastAgainstAll(
    candidate,
    ["#FFFFFF", ...baseSurfaces, softBg, softHover, bgHover, bgActive],
    minRatio,
    "darker",
  );
  const softBorder = mixOklab(primarySafe, bgSurface, 0.34);
  const btnStates = buildBrandButtonStates(primarySafe, false);
  return {
    primary: primarySafe,
    btnBg: primarySafe,
    btnFg: "#FFFFFF",
    btnHover: btnStates.hover,
    btnActive: btnStates.active,
    softBg,
    softHover,
    softBorder,
    bgHover,
    bgActive,
  };
}

/**
 * 迭代收敛暗色模式（obsidian）提亮品牌文本色与深饱和实底主按钮色。
 * @param primary 配方主色种子。
 * @param bgSurface 暗色卡片表面色。
 * @param baseSurfaces 需同时满足对比度的全部暗色表面列表。
 * @returns 收敛后的暗色品牌与按钮角色组。
 */
export function calibrateDarkBrandRole(
  primary: string,
  bgSurface: string,
  baseSurfaces: readonly string[],
): CalibratedBrandRole {
  const pOk = hexToOklch(primary);
  const minRatio = WCAG_CONTRAST_GUARDRAILS.brandText;
  let candidate = oklchToHex(
    Math.max(0.7, Math.min(0.8, pOk.l + 0.18)),
    Math.max(0.11, pOk.c),
    pOk.h,
  );
  let softBg = mixOklab(candidate, bgSurface, 0.17);
  let softHover = mixOklab(candidate, bgSurface, 0.24);
  let bgHover = mixOklab(candidate, bgSurface, 0.1);
  let bgActive = mixOklab(candidate, bgSurface, 0.16);

  for (let pass = 0; pass < 3; pass += 1) {
    candidate = ensureContrastAgainstAll(
      candidate,
      [...baseSurfaces, softBg, softHover, bgHover, bgActive],
      minRatio,
      "lighter",
    );
    softBg = mixOklab(candidate, bgSurface, 0.17);
    softHover = mixOklab(candidate, bgSurface, 0.24);
    bgHover = mixOklab(candidate, bgSurface, 0.1);
    bgActive = mixOklab(candidate, bgSurface, 0.16);
  }
  const primarySafe = ensureContrastAgainstAll(
    candidate,
    [...baseSurfaces, softBg, softHover, bgHover, bgActive],
    minRatio,
    "lighter",
  );
  const softBorder = mixOklab(primarySafe, bgSurface, 0.44);
  const btnPair = ensureSolidButtonPair(
    primary,
    WCAG_CONTRAST_GUARDRAILS.onBrandButton,
    true,
  );
  const btnStates = buildBrandButtonStates(btnPair.bg, true);
  return {
    primary: primarySafe,
    btnBg: btnPair.bg,
    btnFg: btnPair.fg,
    btnHover: btnStates.hover,
    btnActive: btnStates.active,
    softBg,
    softHover,
    softBorder,
    bgHover,
    bgActive,
  };
}
