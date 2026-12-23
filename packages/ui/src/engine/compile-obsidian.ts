/** @file obsidian（极简暗色风）9 角色暗夜色相协同、1px 主题高光描边与 WCAG 护栏编译模块。 */
import {
  buildCalibratedRoleVars,
  buildSafeBrandGradient,
  calibrateAccentRole,
  calibrateDangerButtonRole,
} from "./compile-accent-danger.ts";
import { calibrateDarkBrandRole } from "./compile-roles.ts";
import {
  buildCalibratedTextScale,
  buildExtendedSeedVars,
  buildSharedStyleVars,
  resolveSystemSeeds,
} from "./compile-shared.ts";
import {
  WCAG_CONTRAST_GUARDRAILS,
  compositeHexOver,
  ensureContrastAgainstAll,
} from "./contrast.ts";
import {
  buildBrandScaleVars,
  buildNeutralScaleVars,
  type NeutralSurfacePreset,
} from "./neutral-surfaces.ts";
import { hexToRgbTriplet, mixOklab, oklchToHex } from "./oklch.ts";
import type { AppearanceRecipe } from "./recipes-builtin.ts";

/**
 * 编译 obsidian（极简暗色风）完整语义变量表：暗夜深炭阶梯柔和吸入配方主/暗部色相与高光饰边。
 * @param recipe 9 角色配色配方。
 * @param neutral 中性表面基调预设。
 * @returns 完整极简暗色风 CSS 变量字典（含 10 阶品牌色与 12 阶中性色）。
 */
export function compileObsidianVars(
  recipe: AppearanceRecipe,
  neutral: NeutralSurfacePreset,
): Readonly<Record<string, string>> {
  const { primary, accent } = recipe.seeds;
  const resolved = resolveSystemSeeds(recipe.seeds);
  const darkHue = resolved.inkHue;
  const baseC = Math.max(0.012, neutral.darkChroma);
  const neutralScale = buildNeutralScaleVars(neutral, true);

  const darkTier = (l: number, cScale: number, tint: number): string =>
    mixOklab(primary, oklchToHex(l, baseC * cScale, darkHue), tint);
  const bgCanvas = darkTier(0.118, 0.95, 0.045);
  const bgShell = darkTier(0.144, 1.05, 0.055);
  const bgRecessed = darkTier(0.16, 1.05, 0.06);
  const bgSurface = darkTier(0.188, 1.1, 0.05);
  const bgElevated = darkTier(0.214, 1.12, 0.055);
  const bgOverlay = darkTier(0.236, 1.12, 0.06);

  const baseSurfaces = [
    bgSurface,
    bgCanvas,
    bgShell,
    bgRecessed,
    bgElevated,
    bgOverlay,
  ];
  const brandRole = calibrateDarkBrandRole(primary, bgSurface, baseSurfaces);
  const accentRole = calibrateAccentRole(accent, bgSurface, baseSurfaces, true);
  const dangerBtn = calibrateDangerButtonRole(true);

  const surfaceTop = mixOklab(brandRole.primary, bgSurface, 0.055);
  const textScale = buildCalibratedTextScale(
    [
      oklchToHex(0.958, baseC * 0.32, darkHue),
      oklchToHex(0.77, baseC * 0.62, darkHue),
      oklchToHex(0.68, baseC * 0.55, darkHue),
    ],
    [
      ...baseSurfaces,
      surfaceTop,
      brandRole.softBg,
      brandRole.bgHover,
      compositeHexOver(brandRole.primary, 0.13, bgCanvas),
      compositeHexOver(resolved.glowHex, 0.1, bgCanvas),
    ],
    true,
  );

  const brandScale = buildBrandScaleVars(brandRole.btnBg);
  const borderInput = ensureContrastAgainstAll(
    mixOklab(brandRole.primary, oklchToHex(0.47, baseC * 1.1, darkHue), 0.16),
    [bgSurface],
    WCAG_CONTRAST_GUARDRAILS.inputBorder,
    "lighter",
  );
  const borderTier = (whiteMix: number, brandMix: number): string =>
    mixOklab(
      brandRole.primary,
      mixOklab("#FFFFFF", bgSurface, whiteMix),
      brandMix,
    );
  const borderSubtle = borderTier(0.085, 0.1);
  const borderDefault = borderTier(0.14, 0.14);
  const borderStrong = borderTier(0.25, 0.22);

  const brandRgb = hexToRgbTriplet(brandRole.primary);
  const glowRgb = hexToRgbTriplet(resolved.glowHex);
  const highlightRgb = hexToRgbTriplet(resolved.highlightHex);
  const shellRgb = hexToRgbTriplet(bgShell);
  const overlayRgb = hexToRgbTriplet(bgOverlay);

  const roleVars = buildCalibratedRoleVars(
    brandRole,
    accentRole,
    dangerBtn,
    buildSafeBrandGradient(brandRole.btnBg, brandRole.primary, 120, 0.55),
    26,
  );
  const sharedVars = buildSharedStyleVars("obsidian", true, [
    brandRole.primary,
    accentRole.solid,
    resolved.highlightHex,
    resolved.mutedHex,
  ]);

  return {
    ...neutralScale,
    ...brandScale,
    ...roleVars,
    "--z-bg-canvas": bgCanvas,
    "--z-bg-shell": bgShell,
    "--z-bg-surface": bgSurface,
    "--z-bg-elevated": bgElevated,
    "--z-bg-recessed": bgRecessed,
    "--z-bg-overlay": bgOverlay,
    "--z-row-stripe": mixOklab(brandRole.primary, bgSurface, 0.035),
    "--z-bg-aura":
      `radial-gradient(58% 40% at 16% 0%, rgb(${brandRgb} / 13%) 0%, transparent 64%), ` +
      `radial-gradient(46% 36% at 88% 0%, rgb(${glowRgb} / 10%) 0%, transparent 66%)`,
    "--z-surface-gradient": `linear-gradient(180deg, ${surfaceTop} 0%, ${bgSurface} 100%)`,
    "--z-text-1": textScale.text1,
    "--z-text-2": textScale.text2,
    "--z-text-3": textScale.text3,
    "--z-border-subtle": borderSubtle,
    "--z-border-default": borderDefault,
    "--z-border-strong": borderStrong,
    "--z-border-input": borderInput,
    "--z-border-card": `1px solid ${borderSubtle}`,
    "--z-card-lip": "transparent",
    "--z-shadow-rgb": "0 0 0",
    "--z-shadow-card":
      "0 1px 2px rgb(0 0 0 / 34%), 0 8px 22px rgb(0 0 0 / 32%), inset 0 1px 0 rgb(255 255 255 / 7%)",
    "--z-shadow-overlay":
      "0 16px 42px rgb(0 0 0 / 56%), inset 0 1px 0 rgb(255 255 255 / 9%)",
    "--z-obsidian-top-glow": `linear-gradient(90deg, transparent 8%, rgb(${highlightRgb} / 28%) 50%, transparent 92%)`,
    "--z-scrollbar-thumb": `rgb(${brandRgb} / 34%)`,
    "--z-icon-stroke": "1.75",
    "--z-glass-blur-topbar": "16px",
    "--z-glass-blur-popover": "18px",
    "--z-glass-bg-shell": `rgb(${shellRgb} / 88%)`,
    "--z-glass-bg-topbar": `rgb(${shellRgb} / 90%)`,
    "--z-glass-bg-popover": `rgb(${overlayRgb} / 94%)`,
    "--z-glass-border": borderSubtle,
    ...buildExtendedSeedVars(resolved, bgSurface, true),
    ...sharedVars,
    ...(recipe.overrides?.obsidian ?? {}),
  };
}
