/** @file 式神分支专属特定动作背景与透明底幕选择器 Stage3DBackdropSelector。 */
import { Badge, SegmentedControl } from "@zaiji/ui";
import type {
  StageBackdropOption,
  StageBackdropSurface,
  StageBackdropTriggerMode,
} from "../types.ts";

/** Stage3DBackdropSelector 组件属性。 */
export interface Stage3DBackdropSelectorProps {
  readonly backdrops: readonly StageBackdropOption[];
  readonly activeBackdropId: string;
  readonly onBackdropChange: (id: string) => void;
  readonly triggerMode: StageBackdropTriggerMode;
  readonly onTriggerModeChange: (mode: StageBackdropTriggerMode) => void;
  readonly surface: StageBackdropSurface;
  readonly onSurfaceChange: (surface: StageBackdropSurface) => void;
}

/** 渲染式神专属动作背景选项、按动作触发/常驻调试切换与三档底幕选择。 */
export function Stage3DBackdropSelector({
  backdrops,
  activeBackdropId,
  onBackdropChange,
  triggerMode,
  onTriggerModeChange,
  surface,
  onSurfaceChange,
}: Stage3DBackdropSelectorProps) {
  return (
    <div
      role="group"
      aria-label="式神动作背景与底幕配置"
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
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          gap: 6,
        }}
      >
        <Badge tone="brand">式神背景</Badge>
        {backdrops.map((bg) => {
          const active = bg.id === activeBackdropId;
          return (
            <button
              key={bg.id}
              type="button"
              aria-pressed={active}
              title={bg.desc}
              onClick={() => onBackdropChange(bg.id)}
              className="z-chip z-focusable"
              data-active={active ? "true" : "false"}
            >
              <span>{bg.label}</span>
              <span style={{ fontSize: 10, opacity: 0.75 }}>
                · {bg.kind === "skin" ? "按动作触发" : "纯透明"}
              </span>
            </button>
          );
        })}
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        <SegmentedControl
          ariaLabel="背景特效触发模式"
          value={triggerMode}
          onChange={onTriggerModeChange}
          options={[
            { value: "action", label: "按动作触发 (book/book2)" },
            { value: "always", label: "常驻预览" },
          ]}
        />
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
      </div>
    </div>
  );
}
