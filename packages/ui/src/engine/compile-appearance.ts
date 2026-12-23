/** @file 双轴（风格 × 9 角色配方 × 中性表面）OKLCH 编译调度入口（缺省自动取当前风格专属默认配色）。 */
import {
  normalizeDesignStyleId,
  type DesignStyleId,
  type LegacyDesignStyleId,
} from "../tokens/layout-tokens.ts";
import { compileGlassVars } from "./compile-glass.ts";
import { compileJournalVars } from "./compile-journal.ts";
import { compileObsidianVars } from "./compile-obsidian.ts";
import {
  resolveNeutralSurfacePreset,
  type NeutralSurfaceId,
} from "./neutral-surfaces.ts";
import {
  getStyleDefaultRecipe,
  type AppearanceRecipe,
} from "./recipes-builtin.ts";

/** 编译后的外观结果快照，包含结构化摘要与可直接挂载 DOM 的 CSS 变量字典。 */
export interface CompiledAppearance {
  readonly style: DesignStyleId;
  readonly recipeId: string;
  readonly neutralSurface: NeutralSurfaceId;
  readonly isDark: boolean;
  /** 可一键写入根元素 style 属性的 80+ --z-* 键值对（含 10 阶品牌色与 12 阶中性色）。 */
  readonly cssVars: Readonly<Record<string, string>>;
}

/** 外观编译可选参数。 */
export interface CompileAppearanceOptions {
  /** 可选覆盖的中性表面基调（不传则优先取 recipe.seeds.neutral，再回退风格默认基调）。 */
  readonly neutralSurface?: NeutralSurfaceId;
}

/**
 * 将设计风格、9 角色配色配方与中性表面基调编译为完整的 80+ --z-* 语义令牌表。
 * @param style 目标设计风格（glass / obsidian / journal；自动兼容旧值 zen / vault）。
 * @param recipe 配色配方，缺省自动取当前设计风格的专属默认配色。
 * @param options 中性表面覆写选项。
 * @returns 编译后的外观对象。
 */
export function compileAppearance(
  style: DesignStyleId | LegacyDesignStyleId,
  recipe?: AppearanceRecipe,
  options: CompileAppearanceOptions = {},
): CompiledAppearance {
  const normalizedStyle = normalizeDesignStyleId(style);
  const resolvedRecipe = recipe ?? getStyleDefaultRecipe(normalizedStyle);
  const isDark = normalizedStyle === "obsidian";
  const neutralPreset = resolveNeutralSurfacePreset(
    normalizedStyle,
    options.neutralSurface ?? resolvedRecipe.seeds.neutral,
  );

  let cssVars: Readonly<Record<string, string>>;
  if (normalizedStyle === "obsidian") {
    cssVars = compileObsidianVars(resolvedRecipe, neutralPreset);
  } else if (normalizedStyle === "journal") {
    cssVars = compileJournalVars(resolvedRecipe, neutralPreset);
  } else {
    cssVars = compileGlassVars(resolvedRecipe, neutralPreset);
  }

  return {
    style: normalizedStyle,
    recipeId: resolvedRecipe.id,
    neutralSurface: neutralPreset.id,
    isDark,
    cssVars,
  };
}
