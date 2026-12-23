/** @file 活体预览站外观状态与 DOM 令牌注入 Hook（种子基因 × 中性表面 × URL 同步）。 */
import { useEffect, useMemo, useState } from "react";
import { SHIKIGAMI_THEME_ENTRIES } from "@zaiji/game-assets";
import {
  STYLE_DEFAULT_RECIPES,
  applyAppearanceToElement,
  clampFontSizePx,
  createSeedAppearanceRecipe,
  getStyleDefaultRecipe,
  isStyleDefaultRecipeId,
  sizePxToFontScale,
  type AppearanceRecipe,
  type DensityMode,
  type DesignStyleId,
  type FontStyleMode,
  type RadiusMode,
} from "@zaiji/ui";
import { readInitialAppearanceQuery } from "./playground-router.ts";
import type { NeutralSurfaceOption } from "./sections/PlaygroundThemeCard.tsx";

const PRESET_RECIPES: readonly AppearanceRecipe[] = [
  ...Object.values(STYLE_DEFAULT_RECIPES),
  ...SHIKIGAMI_THEME_ENTRIES.map((s) => s.recipe),
];

/** 管理预览站风格、9 色配方、中性表面、密度、圆角与字风，并实时写入 documentElement。 */
export function usePlaygroundAppearance() {
  const initQuery = useMemo(readInitialAppearanceQuery, []);
  const [style, setStyleState] = useState<DesignStyleId>(initQuery.style);
  const [activeRecipe, setActiveRecipe] = useState<AppearanceRecipe>(
    () =>
      PRESET_RECIPES.find((r) => r.id === initQuery.recipeId) ??
      getStyleDefaultRecipe(initQuery.style),
  );
  const [neutralSurface, setNeutralSurface] = useState<NeutralSurfaceOption>(
    initQuery.neutralSurface,
  );
  const [density, setDensity] = useState<DensityMode>(initQuery.density);
  const [radius, setRadius] = useState<RadiusMode>(initQuery.radius);
  const [fontStyle, setFontStyle] = useState<FontStyleMode>(
    initQuery.fontStyle,
  );
  const [fontSizePx, setFontSizePxState] = useState<number>(
    initQuery.fontSizePx,
  );
  const fontScale = sizePxToFontScale(fontSizePx);
  const setFontSizePx = (next: number): void =>
    setFontSizePxState(clampFontSizePx(next));

  const resolvedNeutral =
    neutralSurface === "auto" ? undefined : neutralSurface;
  const appearanceMemo = useMemo(
    () => ({
      style,
      density,
      radius,
      fontStyle,
      fontScale,
      fontSizePx,
      recipeId: activeRecipe.id,
      neutralSurface,
    }),
    [
      style,
      density,
      radius,
      fontStyle,
      fontScale,
      fontSizePx,
      activeRecipe.id,
      neutralSurface,
    ],
  );

  useEffect(() => {
    applyAppearanceToElement(document.documentElement, {
      style,
      recipe: activeRecipe,
      neutralSurface: resolvedNeutral,
      density,
      radius,
      fontStyle,
      fontSizePx,
    });
  }, [
    style,
    activeRecipe,
    resolvedNeutral,
    density,
    radius,
    fontStyle,
    fontSizePx,
  ]);

  const setStyle = (nextStyle: DesignStyleId): void => {
    setStyleState(nextStyle);
    setActiveRecipe((current) =>
      isStyleDefaultRecipeId(current.id)
        ? getStyleDefaultRecipe(nextStyle)
        : current,
    );
  };

  const selectRecipe = (recipe: AppearanceRecipe): void => {
    setActiveRecipe(recipe);
    setNeutralSurface("auto");
  };

  const selectSeed = (primary: string, accent: string, name: string): void => {
    setActiveRecipe(
      createSeedAppearanceRecipe(primary, resolvedNeutral, accent, name),
    );
  };

  return {
    style,
    setStyle,
    activeRecipe,
    setActiveRecipe: selectRecipe,
    selectSeed,
    neutralSurface,
    setNeutralSurface,
    resolvedNeutral,
    density,
    setDensity,
    radius,
    setRadius,
    fontStyle,
    setFontStyle,
    fontScale,
    fontSizePx,
    setFontSizePx,
    appearanceMemo,
  };
}
