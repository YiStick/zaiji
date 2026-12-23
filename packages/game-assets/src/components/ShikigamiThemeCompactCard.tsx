/** @file 面向终端用户的精简式神主题卡 ShikigamiThemeCompactCard（5 色色带、锁高单行防 CLS、零 #HEX 工程矩阵）。 */
import type { ReactNode } from "react";
import {
  Badge,
  Card,
  type AppearanceRecipe,
  type RecipeColorSwatch,
} from "@zaiji/ui";

const COMPACT_SWATCH_KEYS = new Set([
  "primary",
  "accent",
  "highlight",
  "secondary",
  "surface",
]);
const COMPACT_RIBBON_FLEX = [2.4, 1.5, 1.1, 1, 1.2] as const;

/** 精简模式主题卡内部属性（由 ShikigamiThemeCard 派发）。 */
export interface ShikigamiThemeCompactCardProps {
  /** 主题配色配方数据。 */
  readonly recipe: AppearanceRecipe;
  /** 单行副标题说明文案。 */
  readonly metaText: string;
  /** 可选品级或系统分组徽标文案。 */
  readonly badgeLabel?: string;
  /** 可选状态或推荐标签文案。 */
  readonly tagLabel?: string;
  /** 是否为当前已启用主题。 */
  readonly active: boolean;
  /** 完整 9 角色色卡（内部筛选 5 枚核心色构成色带）。 */
  readonly swatches: readonly RecipeColorSwatch[];
  /** 右上角操作区节点（✓ 已启用徽标与收藏星标按钮）。 */
  readonly actionButtons: ReactNode;
  /** 点击切换选中该配方的回调。 */
  readonly onSelect: (recipe: AppearanceRecipe) => void;
}

/** 渲染终端用户精简主题卡：固定顶行高度防切风格 CLS，用 5 色比例色带呈现整套配色气质。 */
export function ShikigamiThemeCompactCard({
  recipe,
  metaText,
  badgeLabel,
  tagLabel,
  active,
  swatches,
  actionButtons,
  onSelect,
}: ShikigamiThemeCompactCardProps) {
  const compactSwatches = swatches.filter((s) =>
    COMPACT_SWATCH_KEYS.has(s.key),
  );

  return (
    <Card
      interactive
      className="z-theme-card"
      data-variant="compact"
      data-selected={active || undefined}
      aria-pressed={active}
      onClick={() => onSelect(recipe)}
    >
      <div className="z-theme-card-top">
        <div className="z-theme-card-title-row">
          <span className="z-theme-card-name">{recipe.name}</span>
          {badgeLabel && (
            <Badge
              tone={active ? "brand" : "neutral"}
              className="z-theme-card-tag"
            >
              {badgeLabel}
            </Badge>
          )}
          {tagLabel && (
            <Badge
              tone={tagLabel === "最新" ? "accent" : "neutral"}
              className="z-theme-card-tag"
            >
              {tagLabel}
            </Badge>
          )}
        </div>
        {actionButtons}
      </div>
      <div className="z-theme-card-meta" title={metaText}>
        {metaText}
      </div>
      <div
        className="z-theme-card-ribbon"
        data-swatch-count={compactSwatches.length}
        aria-hidden="true"
      >
        {compactSwatches.map((swatch, idx) => (
          <span
            key={swatch.key}
            className="z-theme-card-ribbon-stop"
            style={{
              flex: COMPACT_RIBBON_FLEX[idx],
              background: swatch.color,
            }}
          />
        ))}
      </div>
    </Card>
  );
}
