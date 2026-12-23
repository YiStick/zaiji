/** @file 色彩系统视图的 10 阶种子品牌色板与 12 阶中性表面灰阶展示卡片。 */
import type { CSSProperties } from "react";
import {
  Badge,
  Card,
  ColorSwatch,
  type AppearanceRecipe,
  type DesignStyleId,
  type NeutralSurfacePreset,
} from "@zaiji/ui";

/** PlaygroundColorScalesCard 属性。 */
export interface PlaygroundColorScalesCardProps {
  readonly style: DesignStyleId;
  readonly recipe: AppearanceRecipe;
  readonly neutralPreset: NeutralSurfacePreset;
  readonly cssVars: Readonly<Record<string, string>>;
}

const COL: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 10,
};
const BETWEEN: CSSProperties = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  gap: 8,
};
const SCALE_GRID: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fill, minmax(76px, 1fr))",
  gap: 6,
};
const BRAND_STEPS = [
  "50",
  "100",
  "200",
  "300",
  "400",
  "500",
  "600",
  "700",
  "800",
  "900",
];
const NEUTRAL_STEPS = [
  "0",
  "50",
  "100",
  "200",
  "300",
  "400",
  "500",
  "600",
  "700",
  "800",
  "900",
  "950",
];

/** 渲染 10 阶种子品牌色板（Brand 50–900）与 12 阶中性表面灰阶（Neutral 0–950）。 */
export function PlaygroundColorScalesCard({
  style,
  recipe,
  neutralPreset,
  cssVars,
}: PlaygroundColorScalesCardProps) {
  const surface = cssVars["--z-bg-surface"] ?? "#ffffff";
  return (
    <>
      <Card style={COL}>
        <div style={BETWEEN}>
          <strong>
            1. 种子基因 10 阶品牌色板（{recipe.name} · {recipe.seeds.primary}）
          </strong>
          <div style={{ display: "inline-flex", gap: 6 }}>
            <Badge tone="brand">{style.toUpperCase()}</Badge>
            <Badge tone="accent">{neutralPreset.name}</Badge>
          </div>
        </div>
        <div style={SCALE_GRID}>
          {BRAND_STEPS.map((step) => (
            <ColorSwatch
              key={step}
              color={cssVars[`--z-brand-${step}`] ?? recipe.seeds.primary}
              label={`Brand ${step}`}
            />
          ))}
        </div>
      </Card>

      <Card style={COL}>
        <div style={BETWEEN}>
          <strong>
            2. 中性表面 12 阶灰阶（{neutralPreset.name} ·{" "}
            {neutralPreset.summary}）
          </strong>
          <Badge tone="neutral">Neutral 0–950</Badge>
        </div>
        <div style={SCALE_GRID}>
          {NEUTRAL_STEPS.map((step) => (
            <ColorSwatch
              key={step}
              color={cssVars[`--z-neutral-${step}`] ?? surface}
              label={`N-${step}`}
            />
          ))}
        </div>
      </Card>
    </>
  );
}
