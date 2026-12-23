/** @file 活体预览站顶部总控面板：三风格、字风、字号缩放、密度圆角与种子/中性表面入口。 */
import type { CSSProperties } from "react";
import {
  Card,
  DESIGN_STYLE_META,
  FONT_SIZE_PX_PRESETS,
  FONT_STYLE_MODES,
  SegmentedControl,
  type DensityMode,
  type DesignStyleId,
  type FontStyleMode,
  type RadiusMode,
} from "@zaiji/ui";
import {
  PlaygroundThemeSelectors,
  type NeutralSurfaceOption,
} from "./PlaygroundThemeSelectors.tsx";

export type { NeutralSurfaceOption };
export type ViewportPreset = "100%" | "900px" | "640px";

/** PlaygroundThemeCard 组件属性。 */
export interface PlaygroundThemeCardProps {
  readonly style: DesignStyleId;
  readonly onStyleChange: (next: DesignStyleId) => void;
  readonly density: DensityMode;
  readonly onDensityChange: (next: DensityMode) => void;
  readonly radius: RadiusMode;
  readonly onRadiusChange: (next: RadiusMode) => void;
  readonly fontStyle: FontStyleMode;
  readonly onFontStyleChange: (next: FontStyleMode) => void;
  readonly fontSizePx: number;
  readonly onFontSizePxChange: (next: number) => void;
  readonly viewport: ViewportPreset;
  readonly onViewportChange: (next: ViewportPreset) => void;
  readonly activePrimaryHex: string;
  readonly onSelectSeed: (
    primary: string,
    accent: string,
    name: string,
  ) => void;
  readonly neutralSurface: NeutralSurfaceOption;
  readonly onNeutralSurfaceChange: (next: NeutralSurfaceOption) => void;
}

const DENSITY_OPTIONS = [
  { value: "dense" as const, label: "紧凑" },
  { value: "compact" as const, label: "标准偏紧" },
  { value: "comfortable" as const, label: "舒适" },
  { value: "spacious" as const, label: "舒展" },
];
const RADIUS_OPTIONS = [
  { value: "auto" as const, label: "随风格" },
  { value: "sharp" as const, label: "利落 6px" },
  { value: "medium" as const, label: "适中 12px" },
  { value: "soft" as const, label: "温润 16px" },
  { value: "round" as const, label: "圆融 22px" },
];
const VIEWPORT_OPTIONS = [
  { value: "100%" as const, label: "宽屏桌面" },
  { value: "900px" as const, label: "中屏 900px" },
  { value: "640px" as const, label: "窄屏 640px" },
];
const WRAP_ROW: CSSProperties = {
  display: "flex",
  flexWrap: "wrap",
  alignItems: "center",
  gap: 10,
};

/** 渲染顶层三风格、字风、密度圆角、种子基因与 6 大中性表面控制卡。 */
export function PlaygroundThemeCard(p: PlaygroundThemeCardProps) {
  return (
    <Card style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div id="pg-style-switcher" style={WRAP_ROW}>
        <SegmentedControl
          ariaLabel="切换设计风格"
          value={p.style}
          onChange={p.onStyleChange}
          options={DESIGN_STYLE_META.map((s) => ({
            value: s.id,
            label: s.name,
          }))}
        />
        <SegmentedControl
          ariaLabel="切换字体风格"
          value={p.fontStyle}
          onChange={p.onFontStyleChange}
          options={FONT_STYLE_MODES.map((m) => ({
            value: m.id,
            label: m.name,
          }))}
        />
        <SegmentedControl
          ariaLabel="切换字体大小"
          value={String(p.fontSizePx)}
          onChange={(val) => p.onFontSizePxChange(Number(val))}
          options={FONT_SIZE_PX_PRESETS.map((px) => ({
            value: String(px),
            label: `${px}px`,
          }))}
        />
        <SegmentedControl
          ariaLabel="切换间距密度"
          value={p.density}
          onChange={p.onDensityChange}
          options={DENSITY_OPTIONS}
        />
        <SegmentedControl
          ariaLabel="切换同心圆角"
          value={p.radius}
          onChange={p.onRadiusChange}
          options={RADIUS_OPTIONS}
        />
        <SegmentedControl
          ariaLabel="模拟视口宽度"
          value={p.viewport}
          onChange={p.onViewportChange}
          options={VIEWPORT_OPTIONS}
        />
      </div>

      <PlaygroundThemeSelectors
        isDark={p.style === "obsidian"}
        activePrimaryHex={p.activePrimaryHex}
        onSelectSeed={p.onSelectSeed}
        neutralSurface={p.neutralSurface}
        onNeutralSurfaceChange={p.onNeutralSurfaceChange}
      />
    </Card>
  );
}
