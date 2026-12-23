/** @file 活体预览站种子基因取色器与 6 大标准化中性表面基调选择区。 */
import type { CSSProperties } from "react";
import {
  NEUTRAL_SURFACE_PRESETS,
  SEED_COLOR_PRESETS,
  type NeutralSurfaceId,
} from "@zaiji/ui";

export type NeutralSurfaceOption = "auto" | NeutralSurfaceId;

/** PlaygroundThemeSelectors 组件属性。 */
export interface PlaygroundThemeSelectorsProps {
  readonly isDark: boolean;
  readonly activePrimaryHex: string;
  readonly onSelectSeed: (
    primary: string,
    accent: string,
    name: string,
  ) => void;
  readonly neutralSurface: NeutralSurfaceOption;
  readonly onNeutralSurfaceChange: (next: NeutralSurfaceOption) => void;
}

const DOT = (size: number, background: string): CSSProperties => ({
  width: size,
  height: size,
  borderRadius: 9999,
  background,
  border: "1px solid var(--z-border-default)",
});
const WRAP_ROW: CSSProperties = {
  display: "flex",
  flexWrap: "wrap",
  alignItems: "center",
  gap: 8,
};
const LABEL_STYLE: CSSProperties = {
  fontSize: 12,
  fontWeight: 600,
  color: "var(--z-text-2)",
  minWidth: 64,
};

/** 渲染 8 枚标准种子基因、自由拾色器与 6 大中性表面基调正交调控栏。 */
export function PlaygroundThemeSelectors({
  isDark,
  activePrimaryHex,
  onSelectSeed,
  neutralSurface,
  onNeutralSurfaceChange,
}: PlaygroundThemeSelectorsProps) {
  const normalizedPrimary = activePrimaryHex.toUpperCase();

  return (
    <>
      <div id="pg-recipe-switcher" style={WRAP_ROW}>
        <span style={LABEL_STYLE}>种子基因：</span>
        {SEED_COLOR_PRESETS.map((seed) => {
          const active = seed.primary.toUpperCase() === normalizedPrimary;
          return (
            <button
              key={seed.id}
              type="button"
              aria-pressed={active}
              onClick={() => onSelectSeed(seed.primary, seed.accent, seed.name)}
              className="z-chip z-focusable"
              data-active={active ? "true" : "false"}
            >
              <span style={DOT(9, seed.primary)} aria-hidden="true" />
              <span>{seed.name}</span>
            </button>
          );
        })}
        <label
          className="z-chip"
          style={{ cursor: "pointer", paddingRight: 8 }}
          title="自由拾取任意主色种子基因"
        >
          <input
            type="color"
            aria-label="自定义主色种子"
            value={normalizedPrimary}
            onChange={(e) =>
              onSelectSeed(e.target.value, e.target.value, "自定义种子")
            }
            style={{
              width: 16,
              height: 16,
              padding: 0,
              border: 0,
              background: "transparent",
              cursor: "pointer",
            }}
          />
          <span className="z-num">{normalizedPrimary}</span>
        </label>
      </div>

      <div id="pg-neutral-switcher" style={WRAP_ROW}>
        <span style={LABEL_STYLE}>中性表面：</span>
        <button
          type="button"
          aria-pressed={neutralSurface === "auto"}
          onClick={() => onNeutralSurfaceChange("auto")}
          className="z-chip z-focusable"
          data-active={neutralSurface === "auto" ? "true" : "false"}
        >
          随风格默认
        </button>
        {NEUTRAL_SURFACE_PRESETS.map((preset) => {
          const active = neutralSurface === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              aria-pressed={active}
              onClick={() => onNeutralSurfaceChange(preset.id)}
              className="z-chip z-focusable"
              data-active={active ? "true" : "false"}
              title={preset.summary}
            >
              <span
                style={DOT(9, isDark ? preset.swatchDark : preset.swatchLight)}
                aria-hidden="true"
              />
              <span>{preset.name}</span>
            </button>
          );
        })}
      </div>
    </>
  );
}
