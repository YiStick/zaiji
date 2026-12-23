/** @file 角色多皮肤组合切换器 Stage3DSkinSelector 与舞台 5 态容错模拟栏。 */
import { SegmentedControl } from "@zaiji/ui";
import type { Stage3DPreviewState, StageSkinBundle } from "../types.ts";

const PREVIEW_STATES: readonly {
  readonly value: Stage3DPreviewState;
  readonly label: string;
}[] = [
  { value: "ready", label: "就绪" },
  { value: "loading", label: "加载中" },
  { value: "uninstalled", label: "未下载" },
  { value: "downloading", label: "下载中" },
  { value: "error", label: "报错" },
];

/** Stage3DSkinSelector 组件属性。 */
export interface Stage3DSkinSelectorProps {
  readonly skins: readonly StageSkinBundle[];
  readonly activeSkinId: string;
  readonly onSkinChange: (skinId: string) => void;
  readonly stageState?: Stage3DPreviewState;
  readonly onStageStateChange?: (state: Stage3DPreviewState) => void;
}

/** 渲染皮肤组合胶囊切换条（标注内置实模 ✓ 与扩展皮肤 ↓）及可选 5 态验证开关。 */
export function Stage3DSkinSelector({
  skins,
  activeSkinId,
  onSkinChange,
  stageState,
  onStageStateChange,
}: Stage3DSkinSelectorProps) {
  return (
    <div
      role="group"
      aria-label="角色皮肤组合选择"
      style={{
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 8,
        paddingBottom: 10,
        borderBottom: "1px solid var(--z-border-subtle)",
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
        <span style={{ fontSize: 12, fontWeight: 700 }}>
          ② 皮肤组合 (Stage3DSkinSelector)：
        </span>
        {skins.map((sk) => {
          const active = sk.id === activeSkinId;
          return (
            <button
              key={sk.id}
              type="button"
              aria-pressed={active}
              onClick={() => onSkinChange(sk.id)}
              className="z-chip z-focusable"
              data-active={active ? "true" : "false"}
            >
              <span>
                {sk.name} · {sk.badge} {sk.installed ? "✓" : "↓"}
              </span>
            </button>
          );
        })}
      </div>

      {stageState && onStageStateChange && (
        <SegmentedControl
          ariaLabel="舞台五态容错预览"
          value={stageState}
          onChange={onStageStateChange}
          options={PREVIEW_STATES}
        />
      )}
    </div>
  );
}
