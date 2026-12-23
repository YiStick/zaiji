/** @file 角色内置与自定义台词管理面板 Stage3DDialoguePanel（增删与动作绑定试播）。 */
import { useState } from "react";
import {
  Badge,
  Button,
  Card,
  ChoiceMenu,
  IconButton,
  Input,
  SegmentedControl,
  SplitPane,
  Switch,
} from "@zaiji/ui";
import type { StageActionClipMeta, StageDialogueEntry } from "../types.ts";

/** Stage3DDialoguePanel 组件属性。 */
export interface Stage3DDialoguePanelProps {
  readonly heroName: string;
  readonly lines: readonly StageDialogueEntry[];
  readonly clips: readonly StageActionClipMeta[];
  readonly autoSpeak: boolean;
  readonly onAutoSpeakChange: (next: boolean) => void;
  readonly onPreviewLine: (line: StageDialogueEntry) => void;
  readonly onAddCustomLine: (text: string, trigger: string) => void;
  readonly onRemoveCustomLine: (id: string) => void;
}

/** 渲染角色台词池筛选试播与自定义台词动作绑定编辑器。 */
export function Stage3DDialoguePanel({
  heroName,
  lines,
  clips,
  autoSpeak,
  onAutoSpeakChange,
  onPreviewLine,
  onAddCustomLine,
  onRemoveCustomLine,
}: Stage3DDialoguePanelProps) {
  const [filter, setFilter] = useState<"all" | "builtin" | "custom">("all");
  const [draftText, setDraftText] = useState("");
  const [draftTrigger, setDraftTrigger] = useState<string>("any");

  const visible = lines.filter((l) => filter === "all" || l.source === filter);
  const builtinCount = lines.filter((l) => l.source === "builtin").length;
  const customCount = lines.filter((l) => l.source === "custom").length;

  const handleRandomSpeak = (): void => {
    if (lines.length === 0) return;
    const pick = lines[Math.floor(Math.random() * lines.length)];
    if (pick) onPreviewLine(pick);
  };

  const handleSubmit = (): void => {
    const trimmed = draftText.trim();
    if (!trimmed) return;
    onAddCustomLine(trimmed, draftTrigger);
    setDraftText("");
  };

  const triggerOptions = [
    { value: "any", label: "日常随机触发 (any)" },
    ...clips.slice(0, 12).map((c) => ({
      value: c.id,
      label: `${c.label} (${c.id})`,
    })),
  ];

  return (
    <Card style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          paddingBottom: 8,
          borderBottom: "1px solid var(--z-border-subtle)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <strong style={{ fontSize: 13 }}>
            ⑤ 角色专属台词与自定义台词 (Stage3DDialoguePanel)
          </strong>
          <Badge tone="brand">
            {heroName} · 内置 {builtinCount} 条 + 自定义 {customCount} 条
          </Badge>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <Switch
            checked={autoSpeak}
            onChange={onAutoSpeakChange}
            label="随动作自动弹台词"
          />
          <Button size="sm" variant="secondary" onClick={handleRandomSpeak}>
            随机说一句
          </Button>
        </div>
      </div>

      <SplitPane
        preset="56-44"
        primary={
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <SegmentedControl
              ariaLabel="台词来源筛选"
              value={filter}
              onChange={setFilter}
              options={[
                { value: "all", label: `全部 (${lines.length})` },
                { value: "builtin", label: `内置专属 (${builtinCount})` },
                { value: "custom", label: `我的自定义 (${customCount})` },
              ]}
            />
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {visible.map((item) => (
                <div
                  key={item.id}
                  style={{
                    padding: "7px 10px",
                    borderRadius: "var(--z-radius-recessed)",
                    background: "var(--z-bg-recessed)",
                    border: "1px solid var(--z-border-subtle)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                  }}
                >
                  <button
                    type="button"
                    onClick={() => onPreviewLine(item)}
                    className="z-focusable"
                    style={{
                      border: 0,
                      background: "transparent",
                      textAlign: "left",
                      cursor: "pointer",
                      flex: 1,
                      color: "var(--z-text-1)",
                    }}
                  >
                    <div style={{ fontSize: 12, fontWeight: 500 }}>
                      「{item.text}」
                    </div>
                    <div style={{ fontSize: 10, color: "var(--z-text-3)" }}>
                      {item.source === "custom" ? "自定义" : "内置"} ·{" "}
                      {item.label}
                    </div>
                  </button>
                  {item.source === "custom" && (
                    <IconButton
                      size="sm"
                      icon="trash"
                      label="删除自定义台词"
                      onClick={() => onRemoveCustomLine(item.id)}
                    />
                  )}
                </div>
              ))}
            </div>
          </div>
        }
        secondary={
          <div
            style={{
              padding: 12,
              borderRadius: "var(--z-radius-recessed)",
              background: "var(--z-bg-recessed)",
              border: "1px solid var(--z-border-subtle)",
              display: "flex",
              flexDirection: "column",
              gap: 8,
            }}
          >
            <strong style={{ fontSize: 12 }}>新增自定义动作绑定台词</strong>
            <Input
              value={draftText}
              onChange={(e) => setDraftText(e.target.value)}
              placeholder="输入想让桌崽说的话…"
              aria-label="自定义台词内容"
            />
            <ChoiceMenu
              ariaLabel="绑定触发动作"
              value={draftTrigger}
              onChange={setDraftTrigger}
              options={triggerOptions}
            />
            <Button
              size="sm"
              variant="primary"
              disabled={!draftText.trim()}
              onClick={handleSubmit}
            >
              添加台词并试播
            </Button>
          </div>
        }
      />
    </Card>
  );
}
