/** @file 活体预览站视图 1「色彩系统与配色应用」：色阶、8 层语义表面、WCAG 护栏与式神画廊。 */
import { useState, type CSSProperties } from "react";
import { ShikigamiThemeGallery } from "@zaiji/game-assets";
import {
  Badge,
  Card,
  ColorSwatch,
  SEMANTIC_STATUS_COLORS,
  SkeletonScreen,
  SplitPane,
  compileAppearance,
  contrastRatio,
  resolveNeutralSurfacePreset,
  type AppearanceRecipe,
  type DesignStyleId,
  type NeutralSurfaceId,
} from "@zaiji/ui";
import { PlaygroundColorScalesCard } from "./PlaygroundColorScalesCard.tsx";
import { PlaygroundRarityTypographyCard } from "./PlaygroundRarityTypographyCard.tsx";

/** PlaygroundColorsView 属性。 */
export interface PlaygroundColorsViewProps {
  readonly loading: boolean;
  readonly style: DesignStyleId;
  readonly recipe: AppearanceRecipe;
  readonly neutralSurface?: NeutralSurfaceId;
  readonly onSelectRecipe: (recipe: AppearanceRecipe) => void;
}

const COL: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 10,
};
const ROW: CSSProperties = { display: "flex", flexWrap: "wrap", gap: 8 };
const BETWEEN: CSSProperties = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  gap: 8,
};

/** 渲染 10 阶种子色板、12 阶中性表面、8 层语义表面、实时对比度护栏、功能色与式神画廊。 */
export function PlaygroundColorsView({
  loading,
  style,
  recipe,
  neutralSurface,
  onSelectRecipe,
}: PlaygroundColorsViewProps) {
  const [favIds, setFavIds] = useState<readonly string[]>(["dream"]);
  const compiled = compileAppearance(style, recipe, { neutralSurface });
  const vars = compiled.cssVars;
  const neutralPreset = resolveNeutralSurfacePreset(
    style,
    compiled.neutralSurface,
  );
  const surface = vars["--z-bg-surface"] ?? "#ffffff";
  const st =
    style === "obsidian"
      ? SEMANTIC_STATUS_COLORS.dark
      : SEMANTIC_STATUS_COLORS.light;

  const surfaces = [
    ["L0 Canvas", vars["--z-bg-canvas"] ?? ""],
    ["Shell 侧栏", vars["--z-bg-shell"] ?? ""],
    ["L1 Recessed", vars["--z-bg-recessed"] ?? ""],
    ["L2 Surface", surface],
    ["L2 Elevated", vars["--z-bg-elevated"] ?? surface],
    ["L4 Overlay", vars["--z-bg-overlay"] ?? ""],
    ["Hover 悬停", vars["--z-bg-hover"] ?? ""],
    ["Active 按压", vars["--z-bg-active"] ?? ""],
  ] as const;
  const checks = [
    ["一级正文 (AAA ≥ 10:1)", vars["--z-text-1"] ?? "#111111", 10],
    ["次级说明 (≥ 5.0:1)", vars["--z-text-2"] ?? "#444444", 5],
    ["主钮白字 (AA ≥ 4.5:1)", vars["--z-brand-btn-bg"] ?? "#2563eb", 4.5],
    ["点缀文字 (AA ≥ 4.5:1)", vars["--z-accent-fg"] ?? "#0369a1", 4.5],
  ] as const;
  const statuses = [
    ["成功就绪", st.success.fg],
    ["风险预警", st.warning.fg],
    ["破坏阻断", st.danger.fg],
    ["信息提示", st.info.fg],
  ] as const;

  return (
    <SkeletonScreen
      preset="dashboard"
      loading={loading}
      delayMs={0}
      minDurationMs={0}
    >
      <PlaygroundColorScalesCard
        style={style}
        recipe={recipe}
        neutralPreset={neutralPreset}
        cssVars={vars}
      />

      <SplitPane
        preset="56-44"
        primary={
          <Card style={COL}>
            <strong>3. 8 层语义表面阶梯（Canvas → Surface → Overlay）</strong>
            <div style={ROW}>
              {surfaces.map(([l, c]) => (
                <ColorSwatch key={l} color={c} label={l} />
              ))}
            </div>
          </Card>
        }
        secondary={
          <Card style={COL}>
            <strong>4. OKLCH 实时 WCAG 对比度护栏核验</strong>
            <div className="z-num" style={{ ...COL, gap: 6, fontSize: 12 }}>
              {checks.map(([label, fg, min]) => {
                const bg = label.includes("主钮白字") ? "#FFFFFF" : surface;
                const ratio = contrastRatio(fg, bg);
                return (
                  <div key={label} style={BETWEEN}>
                    <span>{label}</span>
                    <Badge tone={ratio >= min ? "success" : "warning"}>
                      {ratio.toFixed(2)}:1 ✓
                    </Badge>
                  </div>
                );
              })}
            </div>
          </Card>
        }
      />

      <SplitPane
        preset="56-44"
        primary={
          <Card style={COL}>
            <strong>5. 语义状态功能色（严禁被主题覆盖）</strong>
            <div style={ROW}>
              {statuses.map(([l, c]) => (
                <ColorSwatch key={l} color={c} label={l} />
              ))}
            </div>
          </Card>
        }
        secondary={<PlaygroundRarityTypographyCard style={style} />}
      />

      <Card>
        <ShikigamiThemeGallery
          activeRecipeId={recipe.id}
          activeStyle={style}
          favoriteIds={favIds}
          onSelectRecipe={onSelectRecipe}
          onToggleFavorite={(id) =>
            setFavIds((p) =>
              p.includes(id) ? p.filter((x) => x !== id) : [...p, id],
            )
          }
        />
      </Card>
    </SkeletonScreen>
  );
}
