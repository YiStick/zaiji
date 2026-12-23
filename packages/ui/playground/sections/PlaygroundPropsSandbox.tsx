/** @file 交互式组件 Props 实时调试台与 JSX 代码片段生成器。 */
import { useState, type CSSProperties } from "react";
import {
  Badge,
  Button,
  Card,
  CopyText,
  NoticeBanner,
  ProgressBar,
  SegmentedControl,
  SplitPane,
  type NoticeTone,
} from "@zaiji/ui";
import {
  INITIAL_SANDBOX_STATE,
  PlaygroundPropsControls,
  TARGET_OPTS,
  buildSandboxJsx,
  type SandboxState,
} from "./PlaygroundPropsControls.tsx";

const HEADER_ROW: CSSProperties = {
  display: "flex",
  flexWrap: "wrap",
  justifyContent: "space-between",
  alignItems: "center",
  gap: 8,
};

export interface PlaygroundPropsSandboxProps {
  readonly onNotify: (msg: string) => void;
}

/** 渲染对齐主流组件库的「左画布预览 + 右 Props 控制面板 + 底部 JSX 源码」调试台。 */
export function PlaygroundPropsSandbox({
  onNotify,
}: PlaygroundPropsSandboxProps) {
  const [s, setState] = useState<SandboxState>(INITIAL_SANDBOX_STATE);
  const patch = (next: Partial<SandboxState>): void =>
    setState((prev) => ({ ...prev, ...next }));

  const noticeTone: NoticeTone =
    s.tone === "success" || s.tone === "warning" || s.tone === "danger"
      ? s.tone
      : "info";
  const progressTone =
    s.tone === "success" || s.tone === "warning" || s.tone === "danger"
      ? s.tone
      : "brand";
  const jsxSnippet = buildSandboxJsx(s, noticeTone, progressTone);

  return (
    <Card style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={HEADER_ROW}>
        <div>
          <strong>交互式组件 Props 调试台（Live Controls & JSX）</strong>
          <div style={{ fontSize: 12, color: "var(--z-text-2)" }}>
            实时切换属性枚举与布尔状态，检验 4px
            栅格对齐并一键复制标准调用代码。
          </div>
        </div>
        <SegmentedControl
          ariaLabel="选择调试组件"
          value={s.target}
          onChange={(target) => patch({ target })}
          options={TARGET_OPTS}
        />
      </div>

      <SplitPane
        preset="56-44"
        primary={
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div
              style={{
                minHeight: 164,
                padding: 20,
                borderRadius: "var(--z-radius-recessed)",
                border: "1px solid var(--z-border-default)",
                display: "grid",
                placeItems: "center",
                backgroundColor: "var(--z-bg-canvas)",
                backgroundImage: s.showGrid
                  ? "radial-gradient(var(--z-border-strong) 1px, transparent 1px)"
                  : undefined,
                backgroundSize: "16px 16px",
              }}
            >
              {s.target === "Button" && (
                <Button
                  variant={s.btnVariant}
                  size={s.btnSize}
                  shape={s.btnShape}
                  loading={s.loading}
                  disabled={s.disabled}
                  onClick={() => onNotify("调试台按钮点击生效")}
                >
                  {s.label}
                </Button>
              )}
              {s.target === "Badge" && <Badge tone={s.tone}>{s.label}</Badge>}
              {s.target === "NoticeBanner" && (
                <div style={{ width: "100%" }}>
                  <NoticeBanner tone={noticeTone} title={s.label}>
                    快照归档校验通过，可直接发起多核剪枝计算。
                  </NoticeBanner>
                </div>
              )}
              {s.target === "ProgressBar" && (
                <div style={{ width: "100%", maxWidth: 360 }}>
                  <div style={{ ...HEADER_ROW, fontSize: 12, marginBottom: 6 }}>
                    <span>{s.label}</span>
                    <span className="z-num">{s.progress}%</span>
                  </div>
                  <ProgressBar
                    value={s.progress}
                    tone={progressTone}
                    ariaLabel={s.label}
                  />
                </div>
              )}
              {s.target === "Card" && (
                <Card
                  surface={s.recessed ? "recessed" : "elevated"}
                  interactive={!s.recessed}
                  ornament="corner"
                  onClick={() => onNotify("触发交互卡片")}
                >
                  <div style={{ fontWeight: 600 }}>{s.label}</div>
                </Card>
              )}
            </div>

            <Card
              surface="recessed"
              style={{ display: "flex", flexDirection: "column", gap: 6 }}
            >
              <div style={HEADER_ROW}>
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 600,
                    color: "var(--z-text-2)",
                  }}
                >
                  JSX 调用源码
                </span>
                <CopyText
                  value={jsxSnippet}
                  displayText="复制代码"
                  onCopied={() => onNotify("已复制 JSX 代码片段")}
                />
              </div>
              <pre
                style={{
                  margin: 0,
                  fontSize: 11.5,
                  fontFamily: "var(--z-font-mono)",
                  whiteSpace: "pre-wrap",
                  wordBreak: "break-word",
                }}
              >
                {jsxSnippet}
              </pre>
            </Card>
          </div>
        }
        secondary={<PlaygroundPropsControls state={s} onPatch={patch} />}
      />
    </Card>
  );
}
