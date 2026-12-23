/** @file 风格默认 + 式神色彩画廊 ShikigamiThemeGallery（支持 detailed 9 色工程视图与 compact 用户精简视图）。 */
import { useState } from "react";
import {
  Button,
  STYLE_DEFAULT_RECIPES,
  SegmentedControl,
  getStyleDefaultRecipe,
  type AppearanceRecipe,
  type DesignStyleId,
} from "@zaiji/ui";
import { SHIKIGAMI_THEME_ENTRIES } from "../catalog/shikigami-recipes.ts";
import {
  ShikigamiThemeCard,
  type ThemeGalleryVariant,
} from "./ShikigamiThemeCard.tsx";

export type { ThemeGalleryVariant } from "./ShikigamiThemeCard.tsx";

type GalleryScope = "all" | "popular" | "latest" | "custom";

interface GalleryCardItem {
  readonly recipe: AppearanceRecipe;
  readonly metaText: string;
  readonly group: "system" | "popular" | "latest" | "custom";
  readonly badgeLabel?: string;
  readonly tagLabel?: string;
  readonly priority?: number;
}

/** ShikigamiThemeGallery 组件属性。 */
export interface ShikigamiThemeGalleryProps {
  /** 当前已启用的配色配方 ID。 */
  readonly activeRecipeId: string;
  /** 当前生效的设计风格，用于在画廊标注当前风格的专属默认配色（保持稳定排序零 CLS）。 */
  readonly activeStyle?: DesignStyleId;
  /** 已收藏置顶的配色配方 ID 列表。 */
  readonly favoriteIds?: readonly string[];
  /** 可选用户自定义配色配方列表。 */
  readonly customRecipes?: readonly AppearanceRecipe[];
  /** 展示变体，默认 detailed（9 色工程画廊）；compact 为终端用户简洁色带视图。 */
  readonly variant?: ThemeGalleryVariant;
  /** 选择切换配色配方的回调。 */
  readonly onSelectRecipe: (recipe: AppearanceRecipe) => void;
  /** 可选收藏置顶切换回调。 */
  readonly onToggleFavorite?: (recipeId: string) => void;
}

const SCOPE_OPTIONS = [
  { value: "all" as const, label: "全部" },
  { value: "popular" as const, label: "人气式神" },
  { value: "latest" as const, label: "最新式神" },
  { value: "custom" as const, label: "系统与自定义" },
];

const COMPACT_STYLE_SUBTITLES: Readonly<Record<DesignStyleId, string>> = {
  glass: "钴蓝、晴空青与冷岩净白",
  obsidian: "星辉靛紫、极光青与深空玄炭",
  journal: "鸟居朱砂、鎏金松烟与越前和纸",
};

/** 渲染包含 3 套风格专属默认配色、8 套对齐式神配色与自定义配方的双变体主题画廊。 */
export function ShikigamiThemeGallery({
  activeRecipeId,
  activeStyle = "glass",
  favoriteIds = [],
  customRecipes = [],
  variant = "detailed",
  onSelectRecipe,
  onToggleFavorite,
}: ShikigamiThemeGalleryProps) {
  const [scope, setScope] = useState<GalleryScope>("all");
  const isCompact = variant === "compact";
  const favSet = new Set(favoriteIds);
  const currentStyleDefault = getStyleDefaultRecipe(activeStyle);
  const styleDefaultCards: readonly GalleryCardItem[] = (
    ["glass", "obsidian", "journal"] as const
  ).map((styleId) => {
    const recipe = STYLE_DEFAULT_RECIPES[styleId];
    const isCurrent = styleId === activeStyle;
    return {
      recipe,
      metaText: isCompact
        ? COMPACT_STYLE_SUBTITLES[styleId]
        : (recipe.subtitle ?? "风格专属默认 9 色体系"),
      group: "system",
      badgeLabel: recipe.badge ?? "SYS",
      tagLabel: isCompact ? undefined : isCurrent ? "当前风格默认" : undefined,
      priority: 1,
    };
  });

  const allCards: readonly GalleryCardItem[] = [
    ...styleDefaultCards,
    ...SHIKIGAMI_THEME_ENTRIES.map((e) => ({
      recipe: e.recipe,
      metaText: isCompact
        ? `${e.heroName} · ${e.skinTitle}`
        : `${e.rarity} · ${e.heroName} · ${e.skinTitle}`,
      group: e.featuredTag,
      badgeLabel: e.rarity,
      tagLabel: isCompact
        ? e.featuredTag === "latest"
          ? "最新"
          : undefined
        : e.featuredTag === "latest"
          ? "最新"
          : "人气",
      priority: 0,
    })),
    ...customRecipes.map((r) => ({
      recipe: r,
      metaText:
        r.subtitle ??
        (isCompact ? "自定义配色方案" : "用户导入自定义 9 色配方"),
      group: "custom" as const,
      badgeLabel: "自定义",
      priority: 0,
    })),
  ];

  const scoped =
    scope === "all"
      ? allCards
      : scope === "custom"
        ? allCards.filter(
            (it) => it.group === "system" || it.group === "custom",
          )
        : allCards.filter((it) => it.group === scope);

  const sorted = [...scoped].sort((a, b) => {
    const favDiff =
      Number(favSet.has(b.recipe.id)) - Number(favSet.has(a.recipe.id));
    if (favDiff !== 0) return favDiff;
    return (b.priority ?? 0) - (a.priority ?? 0);
  });

  return (
    <div className="z-theme-gallery" data-variant={variant}>
      <div className="z-theme-gallery-toolbar">
        <div className="z-theme-gallery-heading">
          <span className="z-theme-gallery-title">
            {isCompact ? "主题配色" : "9 色主题画廊（3 风格默认 + 8 式神对齐）"}
          </span>
          <SegmentedControl<GalleryScope>
            ariaLabel="筛选配色画廊分组"
            value={scope}
            onChange={setScope}
            options={SCOPE_OPTIONS}
          />
        </div>
        <Button
          size="sm"
          variant="secondary"
          onClick={() => onSelectRecipe(currentStyleDefault)}
        >
          还原系统默认
        </Button>
      </div>

      <div className="z-theme-gallery-grid" data-variant={variant}>
        {sorted.map(({ recipe, metaText, badgeLabel, tagLabel }) => (
          <ShikigamiThemeCard
            key={recipe.id}
            recipe={recipe}
            metaText={metaText}
            badgeLabel={badgeLabel}
            tagLabel={tagLabel}
            active={recipe.id === activeRecipeId}
            favorited={favSet.has(recipe.id)}
            variant={variant}
            onSelect={onSelectRecipe}
            onToggleFavorite={onToggleFavorite}
          />
        ))}
      </div>
    </div>
  );
}
