/** @file 零 React 重渲染的外观 DOM 注入器，同步挂载属性与 75+ --z-* 变量。 */
import {
  DENSITY_PRESETS,
  RADIUS_PRESETS,
  normalizeDesignStyleId,
  resolveRadiusPreset,
  type DensityMode,
  type DesignStyleId,
  type LegacyDesignStyleId,
  type RadiusMode,
} from "../tokens/layout-tokens.ts";
import {
  FONT_SCALE_FACTORS,
  clampFontSizePx,
  fontScaleToSizePx,
  fontSizePxToScaleFactor,
  sizePxToFontScale,
  type FontScaleMode,
  type FontStyleMode,
} from "../tokens/typography-tokens.ts";
import {
  compileAppearance,
  type CompiledAppearance,
} from "./compile-appearance.ts";
import type { NeutralSurfaceId } from "./neutral-surfaces.ts";
import {
  getStyleDefaultRecipe,
  type AppearanceRecipe,
} from "./recipes-builtin.ts";

/** 完整运行时外观挂载参数。 */
export interface ApplyAppearanceInput {
  /** 设计风格（glass / obsidian / journal；兼容旧值 zen / vault）。 */
  readonly style: DesignStyleId | LegacyDesignStyleId;
  /** 配色种子配方（缺省回退至系统「科技钴蓝」）。 */
  readonly recipe?: AppearanceRecipe;
  /** 可选覆写中性表面基调（slate / zinc / graphite / mist / washi / stone）。 */
  readonly neutralSurface?: NeutralSurfaceId;
  /** 间距密度档位，默认 comfortable。 */
  readonly density?: DensityMode;
  /** 圆角档位，默认 auto 跟随风格。 */
  readonly radius?: RadiusMode;
  /** 全局字风模式，默认 modern。 */
  readonly fontStyle?: FontStyleMode;
  /** 全局字号缩放档位（sm 92% / md 100% / lg 108% / xl 116%），默认 md。 */
  readonly fontScale?: FontScaleMode;
  /** 可选精确像素字号（12–20px，提供时优先于 fontScale 线性计算 --z-font-scale）。 */
  readonly fontSizePx?: number;
}

/** 生成密度与同心圆角对应的 CSS 变量映射。 */
export function buildGeometryCssVars(
  style: DesignStyleId | LegacyDesignStyleId,
  density: DensityMode = "comfortable",
  radius: RadiusMode = "auto",
): Readonly<Record<string, string>> {
  const normalizedStyle = normalizeDesignStyleId(style);
  const d = DENSITY_PRESETS[density];
  const rPreset = resolveRadiusPreset(normalizedStyle, radius);
  const r = RADIUS_PRESETS[rPreset];
  return {
    "--z-pad-page-x": `${d.padPageXWide}px`,
    "--z-pad-page-x-narrow": `${d.padPageXNarrow}px`,
    "--z-gap-section": `${d.gapSection}px`,
    "--z-pad-card": `${d.padCard}px`,
    "--z-pad-recessed": `${d.padRecessed}px`,
    "--z-gap-grid": `${d.gapGrid}px`,
    "--z-gap-form": `${d.gapForm}px`,
    "--z-radius-card": `${r.card}px`,
    "--z-radius-recessed": `${r.recessed}px`,
    "--z-radius-ctrl": `${r.control}px`,
    "--z-radius-pill": `${r.pill}px`,
  };
}

/**
 * 将编译后的双轴外观、中性表面、密度、字风与同心圆角同步写入目标根元素（首屏防白闪与三窗同步共用）。
 * @param target 挂载 .zaiji-root 的宿主元素（如 document.documentElement）。
 * @param input 外观输入配置。
 * @returns 已生效的 CompiledAppearance 快照。
 */
export function applyAppearanceToElement(
  target: HTMLElement,
  input: ApplyAppearanceInput,
): CompiledAppearance {
  const normalizedStyle = normalizeDesignStyleId(input.style);
  const density: DensityMode = input.density ?? "comfortable";
  const radius: RadiusMode = input.radius ?? "auto";
  const fontStyle: FontStyleMode = input.fontStyle ?? "modern";
  const hasFontSizePx =
    input.fontSizePx !== undefined && Number.isFinite(input.fontSizePx);
  const resolvedFontSizePx = hasFontSizePx
    ? clampFontSizePx(input.fontSizePx)
    : fontScaleToSizePx(input.fontScale ?? "md");
  const fontScale: FontScaleMode = hasFontSizePx
    ? sizePxToFontScale(resolvedFontSizePx)
    : (input.fontScale ?? "md");
  const scaleFactor = hasFontSizePx
    ? fontSizePxToScaleFactor(resolvedFontSizePx)
    : FONT_SCALE_FACTORS[fontScale];
  const resolvedRadius = resolveRadiusPreset(normalizedStyle, radius);

  const compiled = compileAppearance(
    normalizedStyle,
    input.recipe ?? getStyleDefaultRecipe(normalizedStyle),
    {
      neutralSurface: input.neutralSurface,
    },
  );
  const geoVars = buildGeometryCssVars(normalizedStyle, density, radius);

  target.classList.add("zaiji-root");
  target.dataset.style = compiled.style;
  target.dataset.recipe = compiled.recipeId;
  target.dataset.neutral = compiled.neutralSurface;
  target.dataset.density = density;
  target.dataset.radius = resolvedRadius;
  target.dataset.fontStyle = fontStyle;
  target.dataset.fontScale = fontScale;
  target.dataset.fontSize = String(resolvedFontSizePx);
  target.dataset.colorScheme = compiled.isDark ? "dark" : "light";

  target.style.setProperty("--z-font-scale", String(scaleFactor));
  target.style.setProperty("--z-font-size-px", `${resolvedFontSizePx}px`);

  for (const [key, value] of Object.entries(compiled.cssVars)) {
    target.style.setProperty(key, value);
  }
  for (const [key, value] of Object.entries(geoVars)) {
    target.style.setProperty(key, value);
  }
  return compiled;
}
