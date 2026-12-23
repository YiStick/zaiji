/** @file 阴阳师与英杰分支专属御灵选择器 Stage3DTotemSelector（式神分支严禁挂载）。 */
import { Badge, SegmentedControl } from "@zaiji/ui";
import type { StageBackdropSurface, TotemDisplayMode } from "../types.ts";
import { ONMYOJI_TOTEMS } from "./totem-registry.ts";

/** Stage3DTotemSelector 组件属性。 */
export interface Stage3DTotemSelectorProps {
  readonly supportedTotemIds: readonly string[];
  readonly activeTotemId: string;
  readonly onTotemChange: (totemId: string) => void;
  readonly displayMode: TotemDisplayMode;
  readonly onDisplayModeChange: (mode: TotemDisplayMode) => void;
  readonly surface?: StageBackdropSurface;
  readonly onSurfaceChange?: (surface: StageBackdropSurface) => void;
}

/** 渲染御灵三态模式（不显示 / 施法唤出默认 / 并肩常驻）、御灵切换条与底幕配置。 */
export function Stage3DTotemSelector({
  supportedTotemIds,
  activeTotemId,
  onTotemChange,
  displayMode,
  onDisplayModeChange,
  surface,
  onSurfaceChange,
}: Stage3DTotemSelectorProps) {
  const available = ONMYOJI_TOTEMS.filter((t) =>
    supportedTotemIds.includes(t.id),
  );

  return (
    <div
      role="group"
      aria-label="阴阳师御灵伴随设置"
      style={{
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 8,
        padding: "8px 10px",
        borderRadius: "var(--z-radius-recessed)",
        background: "var(--z-bg-recessed)",
        border: "1px solid var(--z-border-subtle)",
      }}
    >
      <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
        <Badge tone="brand">御灵</Badge>
        {available.map((t) => (
          <button
            key={t.id}
            type="button"
            aria-pressed={t.id === activeTotemId}
            onClick={() => onTotemChange(t.id)}
            className="z-chip z-focusable"
            data-active={t.id === activeTotemId ? "true" : "false"}
          >
            {t.name}
          </button>
        ))}
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        <SegmentedControl
          ariaLabel="御灵显现模式"
          value={displayMode}
          onChange={onDisplayModeChange}
          options={[
            { value: "hidden", label: "不显示" },
            { value: "cast-only", label: "施法唤出" },
            { value: "companion", label: "并肩常驻" },
          ]}
        />
        {surface && onSurfaceChange && (
          <SegmentedControl
            ariaLabel="舞台底幕模式"
            value={surface}
            onChange={onSurfaceChange}
            options={[
              { value: "transparent", label: "透明融入桌面" },
              { value: "theme", label: "主题底" },
              { value: "night", label: "暗夜预览" },
            ]}
          />
        )}
      </div>
    </div>
  );
}
