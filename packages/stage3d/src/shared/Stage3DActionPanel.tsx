/** @file 全量骨骼动作分类检索与循环/单次试播面板 Stage3DActionPanel。 */
import { useMemo, useState } from "react";
import { Button, Card, SearchBar, SegmentedControl } from "@zaiji/ui";
import type {
  StageActionCategory,
  StageActionClipMeta,
  StageLoopMode,
} from "../types.ts";

const CATEGORY_TABS: readonly {
  readonly value: "all" | StageActionCategory;
  readonly label: string;
}[] = [
  { value: "all", label: "全部" },
  { value: "陪伴", label: "陪伴" },
  { value: "表演", label: "表演" },
  { value: "交互", label: "交互" },
  { value: "战斗", label: "战斗" },
];

/** Stage3DActionPanel 组件属性。 */
export interface Stage3DActionPanelProps {
  readonly clips: readonly StageActionClipMeta[];
  readonly totalClipCount: number;
  readonly activeAction: string;
  readonly onActionChange: (actionId: string) => void;
  readonly loopMode: StageLoopMode;
  readonly onLoopModeChange: (mode: StageLoopMode) => void;
  readonly onSendToPet?: (actionId: string) => void;
}

/** 渲染支持四分类筛选、关键词过滤与循环模式切换的 3D 动作试播面板。 */
export function Stage3DActionPanel({
  clips,
  totalClipCount,
  activeAction,
  onActionChange,
  loopMode,
  onLoopModeChange,
  onSendToPet,
}: Stage3DActionPanelProps) {
  const [catTab, setCatTab] = useState<"all" | StageActionCategory>("all");
  const [query, setQuery] = useState("");

  const visibleClips = useMemo(() => {
    const q = query.trim().toLowerCase();
    return clips.filter((c) => {
      const catOk = catTab === "all" || c.cat === catTab;
      const qOk = !q || `${c.label} ${c.id} ${c.cat}`.toLowerCase().includes(q);
      return catOk && qOk;
    });
  }, [clips, catTab, query]);

  return (
    <Card style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
        }}
      >
        <strong style={{ fontSize: 13 }}>
          ④ Stage3DActionPanel（全部动作 · 共 {totalClipCount} 套）
        </strong>
        <SegmentedControl
          ariaLabel="动作循环模式"
          value={loopMode}
          onChange={onLoopModeChange}
          options={[
            { value: "repeat", label: "循环" },
            { value: "once", label: "单次" },
          ]}
        />
      </div>

      <SegmentedControl
        ariaLabel="动作分类筛选"
        value={catTab}
        onChange={setCatTab}
        options={CATEGORY_TABS}
      />
      <SearchBar
        value={query}
        onChange={setQuery}
        placeholder="检索动作名或 clip ID（如 book / 独舞 / 逗猫）…"
      />

      <div
        role="listbox"
        aria-label="动作剪辑列表"
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(152px, 1fr))",
          gap: 6,
          maxHeight: 248,
          overflowY: "auto",
          paddingRight: 2,
        }}
      >
        {visibleClips.map((c) => {
          const on = c.id === activeAction;
          return (
            <button
              key={c.id}
              type="button"
              role="option"
              aria-selected={on}
              onClick={() => onActionChange(c.id)}
              className="z-focusable"
              style={{
                padding: "7px 9px",
                borderRadius: "var(--z-radius-recessed)",
                background: on
                  ? "var(--z-brand-soft-bg)"
                  : "var(--z-bg-recessed)",
                border: `1px solid ${on ? "var(--z-brand-primary)" : "var(--z-border-subtle)"}`,
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 6,
                textAlign: "left",
                cursor: "pointer",
              }}
            >
              <div style={{ minWidth: 0 }}>
                <div
                  style={{
                    fontSize: 12,
                    fontWeight: on ? 700 : 600,
                    color: on ? "var(--z-brand-primary)" : "var(--z-text-1)",
                  }}
                >
                  {on ? `▶ ${c.label}` : c.label}
                </div>
                <div style={{ fontSize: 10, color: "var(--z-text-3)" }}>
                  {c.id} · {c.cat}
                  {c.fxTag ? ` · ${c.fxTag}` : c.playable ? " · 实播" : ""}
                </div>
              </div>
              <span
                className="z-num"
                style={{ fontSize: 10, color: "var(--z-text-3)" }}
              >
                {c.dur}
              </span>
            </button>
          );
        })}
      </div>

      {onSendToPet && (
        <Button
          size="sm"
          variant="primary"
          onClick={() => onSendToPet(activeAction)}
        >
          发送到桌面独立桌宠窗播放
        </Button>
      )}
    </Card>
  );
}
