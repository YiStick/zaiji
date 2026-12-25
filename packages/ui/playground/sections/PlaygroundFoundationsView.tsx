/** @file 活体预览站视图 3「层级、动效与桌面交互」：Z-Index 11 阶、动效实验室、8 态交互与图表色板。 */
import { useState, type CSSProperties } from "react";
import {
  Badge,
  Button,
  Card,
  Collapse,
  Dialog,
  Input,
  MOTION_DURATION_MS,
  MOTION_EASING_TOKENS,
  ProgressBar,
  STYLE_MOTION_PRESETS,
  SkeletonScreen,
  SplitPane,
  Z_INDEX_TOKENS,
  type DesignStyleId,
} from "@zaiji/ui";
import { PlaygroundFoundationsMatrixCard } from "./PlaygroundFoundationsMatrixCard.tsx";

export interface PlaygroundFoundationsViewProps {
  readonly loading: boolean;
  readonly style: DesignStyleId;
}

const COL_GAP: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 10,
};
const Z_ROW: CSSProperties = {
  padding: "6px 10px",
  borderRadius: "var(--z-radius-recessed)",
  background: "var(--z-bg-recessed)",
  display: "flex",
  justifyContent: "space-between",
  fontSize: 12,
};
const TRACK: CSSProperties = {
  flex: 1,
  height: 18,
  borderRadius: 999,
  background: "var(--z-bg-recessed)",
  padding: 2,
};

/** 渲染 L0-L4 高程与 11 阶 Z-Index、交互式动效实验室、8 态交互契约与桌面快捷键。 */
export function PlaygroundFoundationsView({
  loading,
  style,
}: PlaygroundFoundationsViewProps) {
  const [motionMoved, setMotionMoved] = useState(false);
  const [labDialogOpen, setLabDialogOpen] = useState(false);
  const [labShakeKey, setLabShakeKey] = useState(0);
  const durValues = Object.values(MOTION_DURATION_MS);
  const motionSpec = STYLE_MOTION_PRESETS[style];

  return (
    <SkeletonScreen
      preset="dashboard"
      loading={loading}
      delayMs={0}
      minDurationMs={0}
    >
      <SplitPane
        preset="56-44"
        primary={
          <Card style={COL_GAP}>
            <strong>
              1. 高程（L0–L4）与 11 阶命名 Z-Index 令牌（严禁手写 9999）
            </strong>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: 6,
              }}
            >
              {Object.entries(Z_INDEX_TOKENS).map(([key, val]) => (
                <div key={key} className="z-num" style={Z_ROW}>
                  <span>--z-idx-{key}</span>
                  <Badge tone={key === "tour" ? "brand" : "neutral"}>
                    {val}
                  </Badge>
                </div>
              ))}
            </div>
          </Card>
        }
        secondary={
          <Card style={COL_GAP}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 8,
              }}
            >
              <strong>2. 动效实验室（三风格性格 · 合成层零重排）</strong>
              <Badge tone="accent">
                {style} · {motionSpec.enterMs}/{motionSpec.exitMs}ms
              </Badge>
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              <Button
                size="sm"
                variant="primary"
                onClick={() => setMotionMoved((v) => !v)}
              >
                曲线试播
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setLabDialogOpen(true)}
              >
                浮层入退场
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setLabShakeKey((k) => k + 1)}
              >
                报错轻抖
              </Button>
            </div>
            {Object.entries(MOTION_EASING_TOKENS).map(([ename, curve], idx) => {
              const dur = durValues[idx] ?? 220;
              return (
                <div
                  key={ename}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    fontSize: 11,
                  }}
                >
                  <span className="z-num" style={{ width: 92 }}>
                    {ename} ({dur}ms)
                  </span>
                  <div style={TRACK}>
                    <div
                      style={{
                        width: 14,
                        height: 14,
                        borderRadius: 999,
                        background: "var(--z-brand-line)",
                        transform: motionMoved ? "translateX(120px)" : "none",
                        transition: `transform ${dur}ms ${curve}`,
                      }}
                    />
                  </div>
                </div>
              );
            })}
            <ProgressBar indeterminate ariaLabel="不定长往返流光进度条" />
            <div
              key={labShakeKey}
              className={labShakeKey > 0 ? "z-shake-invalid" : undefined}
            >
              <Input
                invalid={labShakeKey > 0}
                readOnly
                value="点击「报错轻抖」预览校验失败微动效"
                aria-label="报错轻抖示例"
              />
            </div>
            <Collapse title="零 JS 平滑网格展开（grid-template-rows）">
              <div style={{ fontSize: 12, color: "var(--z-text-2)" }}>
                纯 CSS grid-template-rows
                平滑高度过渡，自动跟随当前风格动效曲线。
              </div>
            </Collapse>
          </Card>
        }
      />

      <PlaygroundFoundationsMatrixCard style={style} />

      <Dialog
        open={labDialogOpen}
        onClose={() => setLabDialogOpen(false)}
        title="usePresence 浮层入退场实验室"
        description={`当前风格：${style}（${motionSpec.enterMs}/${motionSpec.exitMs}ms）`}
        footer={
          <Button variant="primary" onClick={() => setLabDialogOpen(false)}>
            关闭
          </Button>
        }
      >
        <div style={{ fontSize: 13, color: "var(--z-text-2)" }}>
          点击按钮或按 Esc 关闭弹窗，观察遮罩与面板退场后安全卸载 DOM。
        </div>
      </Dialog>
    </SkeletonScreen>
  );
}
