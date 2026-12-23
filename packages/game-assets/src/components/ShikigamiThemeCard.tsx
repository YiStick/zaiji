/** @file 配色画廊单张主题预览卡 ShikigamiThemeCard（支持 detailed 9 色工程视图与 compact 用户精简视图）。 */
import type { CSSProperties } from "react";
import {
  Badge,
  Card,
  ColorSwatch,
  IconButton,
  NEUTRAL_SURFACE_PRESETS,
  isStyleDefaultRecipeId,
  resolveRecipeSwatches,
  type AppearanceRecipe,
} from "@zaiji/ui";
import { ShikigamiThemeCompactCard } from "./ShikigamiThemeCompactCard.tsx";

/** 主题画廊与主题卡片的展示变体：detailed 保留 9 色工程色卡，compact 面向终端用户精简呈现。 */
export type ThemeGalleryVariant = "detailed" | "compact";

const SWATCH_GRID: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
  gap: 6,
  marginTop: 8,
};
const PALETTE_BAR: CSSProperties = {
  display: "flex",
  height: 10,
  borderRadius: 9999,
  overflow: "hidden",
  border: "1px solid var(--z-border-subtle)",
  marginTop: 10,
};

/** 单张配色配方卡片属性。 */
export interface ShikigamiThemeCardProps {
  /** 主题配色配方数据。 */
  readonly recipe: AppearanceRecipe;
  /** 副标题说明文案。 */
  readonly metaText: string;
  /** 可选品级或系统分组徽标文案。 */
  readonly badgeLabel?: string;
  /** 可选状态或推荐标签文案。 */
  readonly tagLabel?: string;
  /** 是否为当前已启用主题。 */
  readonly active: boolean;
  /** 是否已收藏置顶。 */
  readonly favorited: boolean;
  /** 展示变体，默认 detailed（9 色工程预览）；compact 隐藏 #HEX 工程网格并锁定单行防 CLS。 */
  readonly variant?: ThemeGalleryVariant;
  /** 点击切换选中该配方的回调。 */
  readonly onSelect: (recipe: AppearanceRecipe) => void;
  /** 可选收藏置顶切换回调。 */
  readonly onToggleFavorite?: (recipeId: string) => void;
}

/** 渲染单张风格默认或式神主题预览卡片（detailed 3×3 九色工程卡 / compact 五色色带精简卡）。 */
export function ShikigamiThemeCard({
  recipe,
  metaText,
  badgeLabel,
  tagLabel,
  active,
  favorited,
  variant = "detailed",
  onSelect,
  onToggleFavorite,
}: ShikigamiThemeCardProps) {
  const swatches = resolveRecipeSwatches(recipe);
  const isDefaultRecipe = isStyleDefaultRecipeId(recipe.id);
  const actionButtons = (
    <div className="z-theme-card-actions">
      {active && <span className="z-theme-card-active-badge">✓ 已启用</span>}
      {onToggleFavorite && !isDefaultRecipe && (
        <IconButton
          size="sm"
          icon="star"
          active={variant === "compact" ? favorited : undefined}
          label={favorited ? "取消收藏" : "收藏置顶"}
          onClick={(e) => {
            e.stopPropagation();
            onToggleFavorite(recipe.id);
          }}
        />
      )}
    </div>
  );

  if (variant === "compact") {
    return (
      <ShikigamiThemeCompactCard
        recipe={recipe}
        metaText={metaText}
        badgeLabel={badgeLabel}
        tagLabel={tagLabel}
        active={active}
        swatches={swatches}
        actionButtons={actionButtons}
        onSelect={onSelect}
      />
    );
  }

  const neutralLabel = recipe.seeds.neutral
    ? NEUTRAL_SURFACE_PRESETS.find((p) => p.id === recipe.seeds.neutral)?.name
    : undefined;

  return (
    <Card
      interactive
      className="z-theme-card"
      data-variant="detailed"
      data-selected={active || undefined}
      aria-pressed={active}
      onClick={() => onSelect(recipe)}
    >
      <div className="z-theme-card-head">
        <div style={{ minWidth: 0 }}>
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              gap: 6,
              fontWeight: 700,
            }}
          >
            <span>{recipe.name}</span>
            {badgeLabel && (
              <Badge tone={active ? "brand" : "neutral"}>{badgeLabel}</Badge>
            )}
            {tagLabel && (
              <Badge
                tone={
                  tagLabel === "最新" || tagLabel === "当前风格默认"
                    ? "accent"
                    : "neutral"
                }
              >
                {tagLabel}
              </Badge>
            )}
            {neutralLabel && <Badge tone="neutral">{neutralLabel}</Badge>}
          </div>
          <div style={{ fontSize: 11, color: "var(--z-text-2)", marginTop: 2 }}>
            {metaText}
          </div>
        </div>
        {actionButtons}
      </div>

      <div style={PALETTE_BAR} aria-hidden="true">
        {swatches.map((swatch, idx) => (
          <span
            key={swatch.key}
            style={{
              flex: idx === 0 ? 2.2 : idx === 1 ? 1.4 : 1,
              background: swatch.color,
            }}
          />
        ))}
      </div>

      <div style={SWATCH_GRID}>
        {swatches.map((swatch) => (
          <ColorSwatch
            key={swatch.key}
            color={swatch.color}
            label={swatch.label}
            size={20}
          />
        ))}
      </div>
    </Card>
  );
}
