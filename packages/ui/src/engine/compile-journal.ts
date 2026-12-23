/** @file journal（平安京手账）9 角色染宣和纸层次、墨韵描边与 WCAG 护栏编译模块。 */
import {
  buildCalibratedRoleVars,
  buildSafeBrandGradient,
  calibrateAccentRole,
  calibrateDangerButtonRole,
} from "./compile-accent-danger.ts";
import { calibrateLightBrandRole } from "./compile-roles.ts";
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
import { hexToOklch, hexToRgbTriplet, mixOklab, oklchToHex } from "./oklch.ts";
import type { AppearanceRecipe } from "./recipes-builtin.ts";

/**
 * 编译 journal（平安京手账）完整语义变量表：以越前和纸为骨、9 角色染宣入纸。
 * @param recipe 9 角色配色配方。
 * @param neutral 中性表面基调预设（默认 washi 素宣和纸）。
 * @returns 完整平安京手账 CSS 变量字典（含 10 阶品牌色与 12 阶中性色）。
 */
export function compileJournalVars(
  recipe: AppearanceRecipe,
  neutral: NeutralSurfacePreset,
): Readonly<Record<string, string>> {
  const { primary, accent } = recipe.seeds;
  const resolved = resolveSystemSeeds(recipe.seeds);
  const h = neutral.hue;
  const c = Math.max(0.005, neutral.lightChroma);
  const neutralScale = buildNeutralScaleVars(neutral, false);
  const canvasOk = hexToOklch(resolved.canvasSeed);
  const surfaceOk = hexToOklch(resolved.surfaceSeed);

  const canvasTone = oklchToHex(
    0.954,
    Math.min(0.024, Math.max(0.011, canvasOk.c * 0.9)),
    canvasOk.c > 0.004 ? canvasOk.h : h,
  );
  const surfaceTone = oklchToHex(
    0.988,
    Math.min(0.013, Math.max(0.006, surfaceOk.c * 0.7)),
    surfaceOk.c > 0.004 ? surfaceOk.h : h,
  );

  const bgCanvas = mixOklab(
    primary,
    mixOklab(canvasTone, oklchToHex(0.958, c * 0.95, h), 0.55),
    0.04,
  );
  const bgShell = mixOklab(
    primary,
    mixOklab(canvasTone, oklchToHex(0.942, c * 1.05, h), 0.5),
    0.055,
  );
  const bgRecessed = mixOklab(
    primary,
    mixOklab(resolved.borderSeed, oklchToHex(0.938, c * 0.95, h), 0.2),
    0.05,
  );
  const bgSurface = mixOklab(surfaceTone, oklchToHex(0.992, c * 0.4, h), 0.55);
  const bgElevated = mixOklab(surfaceTone, "#FFFFFF", 0.35);
  const bgOverlay = mixOklab(surfaceTone, "#FFFFFF", 0.4);

  const baseSurfaces = [
    bgSurface,
    bgCanvas,
    bgShell,
    bgRecessed,
    bgElevated,
    bgOverlay,
    compositeHexOver(primary, 0.08, bgCanvas),
    compositeHexOver(resolved.glowHex, 0.08, bgCanvas),
  ];
  const brandRole = calibrateLightBrandRole(
    primary,
    bgSurface,
    baseSurfaces,
    0.11,
    0.17,
  );
  const accentRole = calibrateAccentRole(
    accent,
    bgSurface,
    baseSurfaces,
    false,
  );
  const dangerBtn = calibrateDangerButtonRole(false);

  const textScale = buildCalibratedTextScale(
    [
      oklchToHex(0.22, Math.min(0.02, c * 1.2), resolved.inkHue),
      oklchToHex(0.42, Math.min(0.022, c * 1.2), resolved.inkHue),
      oklchToHex(0.48, Math.min(0.018, c * 1.05), resolved.inkHue),
    ],
    [
      ...baseSurfaces,
      brandRole.softBg,
      brandRole.bgHover,
      compositeHexOver(brandRole.primary, 0.08, bgCanvas),
    ],
    false,
  );

  const brandScale = buildBrandScaleVars(brandRole.primary);
  const borderMix = mixOklab(
    resolved.borderSeed,
    oklchToHex(0.855, c * 1.15, h),
    0.48,
  );
  const borderSubtle = mixOklab(bgSurface, borderMix, 0.38);
  const borderDefault = mixOklab(brandRole.primary, borderMix, 0.14);
  const borderStrong = mixOklab(brandRole.primary, borderMix, 0.3);
  const paperEdge = mixOklab(resolved.borderSeed, borderDefault, 0.45);
  const borderInput = ensureContrastAgainstAll(
    mixOklab(borderMix, oklchToHex(0.6, Math.min(0.02, c * 1.2), h), 0.35),
    [bgSurface],
    WCAG_CONTRAST_GUARDRAILS.inputBorder,
    "darker",
  );

  const brandRgb = hexToRgbTriplet(brandRole.primary);
  const glowRgb = hexToRgbTriplet(resolved.glowHex);
  const surfaceRgb = hexToRgbTriplet(bgSurface);
  const shellRgb = hexToRgbTriplet(bgShell);
  const shadowRgb = hexToRgbTriplet(
    oklchToHex(0.26, Math.min(0.02, c * 1.2), resolved.inkHue),
  );

  const roleVars = buildCalibratedRoleVars(
    brandRole,
    accentRole,
    dangerBtn,
    buildSafeBrandGradient(brandRole.btnBg, accentRole.solid, 135, 0.45),
    19,
  );
  const sharedVars = buildSharedStyleVars("journal", false, [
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
    "--z-row-stripe": mixOklab(bgCanvas, bgSurface, 0.45),
    "--z-bg-aura":
      `radial-gradient(56% 42% at 10% 0%, rgb(${brandRgb} / 8%) 0%, transparent 64%), ` +
      `radial-gradient(48% 40% at 92% 96%, rgb(${glowRgb} / 8%) 0%, transparent 66%)`,
    "--z-surface-gradient": `linear-gradient(180deg, ${bgElevated} 0%, ${bgSurface} 100%)`,
    "--z-text-1": textScale.text1,
    "--z-text-2": textScale.text2,
    "--z-text-3": textScale.text3,
    "--z-border-subtle": borderSubtle,
    "--z-border-default": borderDefault,
    "--z-border-strong": borderStrong,
    "--z-border-input": borderInput,
    "--z-border-card": `1px solid ${borderDefault}`,
    "--z-card-lip": paperEdge,
    "--z-shadow-rgb": shadowRgb,
    "--z-shadow-card": `0 1px 0 ${paperEdge}, 0 3px 10px rgb(${shadowRgb} / 6%)`,
    "--z-shadow-overlay": `0 2px 0 ${paperEdge}, 0 12px 30px rgb(${shadowRgb} / 13%)`,
    "--z-obsidian-top-glow": "none",
    "--z-scrollbar-thumb": `rgb(${brandRgb} / 30%)`,
    "--z-icon-stroke": "1.8",
    "--z-glass-blur-topbar": "10px",
    "--z-glass-blur-popover": "12px",
    "--z-glass-bg-shell": `rgb(${shellRgb} / 93%)`,
    "--z-glass-bg-topbar": `rgb(${surfaceRgb} / 93%)`,
    "--z-glass-bg-popover": `rgb(${surfaceRgb} / 96%)`,
    "--z-glass-border": borderDefault,
    ...buildExtendedSeedVars(resolved, bgSurface, false),
    ...sharedVars,
    ...(recipe.overrides?.journal ?? {}),
  };
}
