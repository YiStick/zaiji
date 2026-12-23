/** @file @zaiji/ui OKLCH 双轴编译引擎、9 角色配方、3 风格默认配色、6 大中性表面与 WCAG 护栏显式出口。 */
export {
  hexToOklch,
  hexToRgb,
  hexToRgbTriplet,
  mixOklab,
  oklchToHex,
  rgbToHex,
  type OklchColor,
} from "./oklch.ts";
export {
  WCAG_CONTRAST_GUARDRAILS,
  compositeHexOver,
  contrastRatio,
  ensureContrastAgainstAll,
  ensureSolidButtonPair,
  relativeLuminance,
  type SolidButtonColorPair,
} from "./contrast.ts";
export {
  NEUTRAL_SURFACE_PRESETS,
  SEED_COLOR_PRESETS,
  buildBrandScaleVars,
  buildNeutralScaleVars,
  isNeutralSurfaceId,
  resolveNeutralSurfacePreset,
  type NeutralSurfaceId,
  type NeutralSurfacePreset,
  type SeedColorPreset,
} from "./neutral-surfaces.ts";
export {
  DESIGN_STYLE_META,
  STYLE_DEFAULT_RECIPES,
  SYSTEM_APPEARANCE_RECIPE,
  getStyleDefaultRecipe,
  isStyleDefaultRecipeId,
  resolveRecipeSwatches,
  type AppearanceRecipe,
  type AppearanceRecipeKind,
  type AppearanceSeeds,
  type RecipeColorSwatch,
} from "./recipes-builtin.ts";
export {
  createSeedAppearanceRecipe,
  parseAppearanceRecipe,
} from "./recipes-parser.ts";
export {
  compileAppearance,
  type CompileAppearanceOptions,
  type CompiledAppearance,
} from "./compile-appearance.ts";
export {
  applyAppearanceToElement,
  buildGeometryCssVars,
  type ApplyAppearanceInput,
} from "./apply-appearance.ts";
