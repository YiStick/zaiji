/** @file glass（现代科技风）9 角色全表面色相协同、冷岩净白层次与 WCAG 护栏编译模块。 */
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
 * 编译 glass（现代科技风）完整语义变量表：9 角色同步驱动画布、侧栏、卡片、凹槽、边框与光晕。
 * @param recipe 9 角色配色配方。
 * @param neutral 中性表面基调预设。
 * @returns 完整现代科技风 CSS 变量字典（含 10 阶品牌色与 12 阶中性色）。
 */
export function compileGlassVars(
  recipe: AppearanceRecipe,
  neutral: NeutralSurfacePreset,
): Readonly<Record<string, string>> {
  const { primary, accent } = recipe.seeds;
  const resolved = resolveSystemSeeds(recipe.seeds);
  const h = neutral.hue;
  const c = neutral.lightChroma;
  const neutralScale = buildNeutralScaleVars(neutral, false);

  const baseCanvas = oklchToHex(0.964, c * 0.72, h);
  const baseShell = oklchToHex(0.978, c * 0.52, h);
  const baseRecessed = oklchToHex(0.948, c * 0.85, h);
  const canvasOk = hexToOklch(resolved.canvasSeed);
  const surfaceOk = hexToOklch(resolved.surfaceSeed);
  const primaryHue = hexToOklch(primary).h;

  const canvasTone = oklchToHex(
    0.962,
    Math.min(0.022, Math.max(0.01, canvasOk.c * 0.85)),
    canvasOk.c > 0.005 ? canvasOk.h : primaryHue,
  );
  const surfaceTone = oklchToHex(
    0.994,
    Math.min(0.009, surfaceOk.c * 0.55),
    surfaceOk.c > 0.004 ? surfaceOk.h : primaryHue,
  );

  const bgCanvas = mixOklab(
    primary,
    mixOklab(canvasTone, baseCanvas, 0.52),
    0.035,
  );
  const bgShell = mixOklab(
    primary,
    mixOklab(surfaceTone, baseShell, 0.5),
    0.045,
  );
  const bgRecessed = mixOklab(
    primary,
    mixOklab(resolved.borderSeed, baseRecessed, 0.16),
    0.05,
  );
  const bgSurface = mixOklab(surfaceTone, "#FFFFFF", 0.38);
  const bgElevated = "#FFFFFF";
  const bgOverlay = mixOklab(surfaceTone, "#FFFFFF", 0.28);

  const baseSurfaces = [
    bgSurface,
    bgCanvas,
    bgShell,
    bgRecessed,
    bgElevated,
    bgOverlay,
    compositeHexOver(primary, 0.11, bgCanvas),
    compositeHexOver(resolved.glowHex, 0.09, bgCanvas),
    compositeHexOver(accent, 0.06, bgCanvas),
  ];
  const brandRole = calibrateLightBrandRole(
    primary,
    bgSurface,
    baseSurfaces,
    0.11,
    0.16,
  );
  const accentRole = calibrateAccentRole(
    accent,
    bgSurface,
    baseSurfaces,
    false,
  );
  const dangerBtn = calibrateDangerButtonRole(false);

  const inkC = Math.min(0.02, c * 1.15);
  const textScale = buildCalibratedTextScale(
    [
      oklchToHex(0.2, inkC, resolved.inkHue),
      oklchToHex(0.42, inkC * 1.1, resolved.inkHue),
      oklchToHex(0.49, inkC * 0.9, resolved.inkHue),
    ],
    [
      ...baseSurfaces,
      brandRole.softBg,
      brandRole.bgHover,
      compositeHexOver(brandRole.primary, 0.11, bgCanvas),
      compositeHexOver(accentRole.solid, 0.06, bgCanvas),
    ],
    false,
  );

  const brandScale = buildBrandScaleVars(brandRole.primary);
  const borderMixBase = mixOklab(
    resolved.borderSeed,
    oklchToHex(0.87, c * 1.05, h),
    0.42,
  );
  const borderSubtle = mixOklab(bgSurface, borderMixBase, 0.42);
  const borderDefault = mixOklab(brandRole.primary, borderMixBase, 0.12);
  const borderStrong = mixOklab(brandRole.primary, borderMixBase, 0.28);
  const borderInput = ensureContrastAgainstAll(
    mixOklab(resolved.borderSeed, oklchToHex(0.6, c * 1.1, h), 0.35),
    [bgSurface],
    WCAG_CONTRAST_GUARDRAILS.inputBorder,
    "darker",
  );

  const brandRgb = hexToRgbTriplet(brandRole.primary);
  const glowRgb = hexToRgbTriplet(resolved.glowHex);
  const accentRgb = hexToRgbTriplet(accentRole.solid);
  const surfaceRgb = hexToRgbTriplet(bgSurface);
  const shellRgb = hexToRgbTriplet(bgShell);
  const shadowRgb = hexToRgbTriplet(oklchToHex(0.22, 0.016, resolved.inkHue));

  const roleVars = buildCalibratedRoleVars(
    brandRole,
    accentRole,
    dangerBtn,
    buildSafeBrandGradient(brandRole.btnBg, accentRole.solid, 125, 0.55),
    22,
  );
  const sharedVars = buildSharedStyleVars("glass", false, [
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
    "--z-row-stripe": mixOklab(bgCanvas, bgSurface, 0.42),
    "--z-bg-aura":
      `radial-gradient(62% 44% at 12% 0%, rgb(${brandRgb} / 11%) 0%, transparent 64%), ` +
      `radial-gradient(50% 40% at 90% 2%, rgb(${glowRgb} / 9%) 0%, transparent 66%), ` +
      `radial-gradient(42% 34% at 80% 96%, rgb(${accentRgb} / 6%) 0%, transparent 64%)`,
    "--z-surface-gradient": `linear-gradient(180deg, ${bgElevated} 0%, ${bgSurface} 100%)`,
    "--z-text-1": textScale.text1,
    "--z-text-2": textScale.text2,
    "--z-text-3": textScale.text3,
    "--z-border-subtle": borderSubtle,
    "--z-border-default": borderDefault,
    "--z-border-strong": borderStrong,
    "--z-border-input": borderInput,
    "--z-border-card": `1px solid ${borderDefault}`,
    "--z-card-lip": "transparent",
    "--z-shadow-rgb": shadowRgb,
    "--z-shadow-card": `0 1px 2px rgb(${shadowRgb} / 5%), 0 4px 12px rgb(${shadowRgb} / 6%)`,
    "--z-shadow-overlay": `0 12px 32px rgb(${shadowRgb} / 13%), 0 2px 6px rgb(${shadowRgb} / 7%)`,
    "--z-obsidian-top-glow": "none",
    "--z-scrollbar-thumb": `rgb(${brandRgb} / 28%)`,
    "--z-icon-stroke": "1.75",
    "--z-glass-blur-topbar": "16px",
    "--z-glass-blur-popover": "18px",
    "--z-glass-bg-shell": `rgb(${shellRgb} / 86%)`,
    "--z-glass-bg-topbar": `rgb(${surfaceRgb} / 86%)`,
    "--z-glass-bg-popover": `rgb(${surfaceRgb} / 94%)`,
    "--z-glass-border": borderSubtle,
    ...buildExtendedSeedVars(resolved, bgSurface, false),
    ...sharedVars,
    ...(recipe.overrides?.glass ?? {}),
  };
}
