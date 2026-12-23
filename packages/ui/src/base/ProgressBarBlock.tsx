/** @file 轻量进度条区块 ProgressBarBlock（阶段标题 + 等宽百分比/不定态 + ProgressBar + 辅助说明）。 */
import type { ReactNode } from "react";
import type { BadgeTone } from "./Badge.tsx";
import { ProgressBar } from "./Progress.tsx";

/** ProgressBarBlock 组件属性。 */
export interface ProgressBarBlockProps {
  /** 当前阶段文案，展示在进度条左侧。 */
  readonly label: ReactNode;
  /** 进度条无障碍名称，默认「任务进度」。 */
  readonly progressLabel?: string;
  /** 真实完成量；省略或非有限数时渲染不定长流光条。 */
  readonly value?: number;
  /** 进度总量，默认 100；非正数时按不定进度处理。 */
  readonly max?: number;
  /** 可选自定义右侧状态文案，省略时确定进度自动展示等宽百分比。 */
  readonly statusText?: ReactNode;
  /** 不定进度时右侧展示的状态文案（如「处理中」）。 */
  readonly indeterminateText?: ReactNode;
  /** 进度条下方辅助说明。 */
  readonly detail?: ReactNode;
  /** 可选附加内容（明细行或阶段节点）。 */
  readonly children?: ReactNode;
  /** 外观变体：'surface' 独立卡片，'plain' 嵌入已有弹框或面板。 */
  readonly variant?: "surface" | "plain";
  /** 可选颜色语义，省略时满进度自动切换为 'success'。 */
  readonly tone?: BadgeTone;
  /** 附加外层类名。 */
  readonly className?: string;
}

/**
 * 渲染带实时状态播报与等宽百分比的进度区块，绝不伪造未知任务进度。
 * @param props 阶段文案、真实数值/总量与外观配置。
 * @returns role="status" 的进度条区块容器。
 */
export function ProgressBarBlock({
  label,
  progressLabel = "任务进度",
  value,
  max = 100,
  statusText,
  indeterminateText,
  detail,
  children,
  variant = "surface",
  tone,
  className,
}: ProgressBarBlockProps) {
  const determinate =
    value !== undefined &&
    Number.isFinite(value) &&
    Number.isFinite(max) &&
    max > 0;
  const completed = determinate ? Math.max(0, Math.min(value, max)) : undefined;
  const percent =
    determinate && completed !== undefined
      ? Math.floor((completed / max) * 100)
      : null;

  let resolvedStatus: ReactNode = null;
  if (statusText !== undefined) {
    resolvedStatus = statusText;
  } else if (percent !== null) {
    resolvedStatus = `${percent}%`;
  } else if (indeterminateText !== undefined) {
    resolvedStatus = indeterminateText;
  }

  const resolvedTone: BadgeTone =
    tone ??
    (determinate && completed !== undefined && completed >= max
      ? "success"
      : "brand");

  return (
    <section
      role="status"
      aria-live="polite"
      data-variant={variant}
      className={
        className ? `z-progress-block ${className}` : "z-progress-block"
      }
    >
      <div className="z-progress-block-head">
        <strong className="z-progress-block-label">{label}</strong>
        {resolvedStatus !== null && (
          <span className="z-progress-block-percent">{resolvedStatus}</span>
        )}
      </div>
      <ProgressBar
        ariaLabel={progressLabel}
        value={completed}
        max={determinate ? max : undefined}
        indeterminate={!determinate}
        tone={resolvedTone}
        height={8}
      />
      {detail !== undefined && detail !== null && detail !== false && (
        <p className="z-progress-block-detail">{detail}</p>
      )}
      {children}
    </section>
  );
}
