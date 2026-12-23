/** @file 线性进度条 ProgressBar 与环形进度盘 ProgressRing 原语。 */
import type { BadgeTone } from "./Badge.tsx";

const TONE_FILL: Readonly<Record<BadgeTone, string>> = {
  neutral: "var(--z-text-3)",
  brand: "var(--z-brand-primary)",
  accent: "var(--z-accent-solid)",
  success: "var(--z-success-fg)",
  warning: "var(--z-warning-fg)",
  danger: "var(--z-danger-fg)",
  info: "var(--z-info-fg)",
};

const BAR_FILL: Readonly<Record<BadgeTone, string>> = {
  ...TONE_FILL,
  brand: "var(--z-brand-line)",
};

/** ProgressBar 组件属性。 */
export interface ProgressBarProps {
  /** 当前进度值（0..max）；省略且 indeterminate=true 时展示往返流光。 */
  readonly value?: number;
  /** 进度最大值，默认 100。 */
  readonly max?: number;
  /** 是否处于未知耗时的不定长忙碌态。 */
  readonly indeterminate?: boolean;
  /** 颜色语义，默认 'brand'。 */
  readonly tone?: BadgeTone;
  /** 轨道像素高度，默认 8。 */
  readonly height?: number;
  /** 无障碍说明。 */
  readonly ariaLabel?: string;
  /** 附加轨道类名。 */
  readonly className?: string;
}

/** 渲染水平进度条原语（GPU 合成层平滑过渡 + 进行中流光扫过动效）。 */
export function ProgressBar({
  value = 0,
  max = 100,
  indeterminate = false,
  tone = "brand",
  height = 8,
  ariaLabel = "当前进度",
  className,
}: ProgressBarProps) {
  const safeMax = Number.isFinite(max) && max > 0 ? max : 100;
  const clamped = Math.max(0, Math.min(safeMax, value));
  const ratio = clamped / safeMax;
  const isActive = !indeterminate && ratio > 0 && ratio < 1;
  const isComplete = !indeterminate && ratio >= 1;
  return (
    <div
      role="progressbar"
      aria-label={ariaLabel}
      aria-valuemin={0}
      aria-valuemax={indeterminate ? undefined : safeMax}
      aria-valuenow={indeterminate ? undefined : Math.round(clamped)}
      className={
        className ? `z-progress-track ${className}` : "z-progress-track"
      }
      style={{
        width: "100%",
        height,
        border: "1px solid var(--z-border-subtle)",
      }}
    >
      <div
        className="z-progress-bar"
        data-indeterminate={indeterminate ? "true" : undefined}
        data-active={isActive ? "true" : undefined}
        data-complete={isComplete ? "true" : undefined}
        style={{
          width: indeterminate ? undefined : "100%",
          background: BAR_FILL[tone],
          transform: indeterminate ? undefined : `scaleX(${ratio})`,
          willChange: "transform",
        }}
      />
    </div>
  );
}

/** ProgressRing 环形进度属性。 */
export interface ProgressRingProps {
  /** 0..100 进度百分比。 */
  readonly value: number;
  /** 外径像素尺寸，默认 40。 */
  readonly size?: number;
  /** 描边像素粗细，默认 4。 */
  readonly strokeWidth?: number;
  /** 颜色语义，默认 'brand'。 */
  readonly tone?: BadgeTone;
  /** 是否在环心显示百分比数字，默认 true。 */
  readonly showLabel?: boolean;
  /** 无障碍说明。 */
  readonly ariaLabel?: string;
}

/** 渲染精确 SVG 圆弧进度环。 */
export function ProgressRing({
  value,
  size = 40,
  strokeWidth = 4,
  tone = "brand",
  showLabel = true,
  ariaLabel = "完成比例",
}: ProgressRingProps) {
  const clamped = Math.max(0, Math.min(100, value));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - clamped / 100);

  return (
    <span
      role="progressbar"
      aria-label={ariaLabel}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(clamped)}
      style={{
        position: "relative",
        display: "inline-grid",
        placeItems: "center",
        width: size,
        height: size,
      }}
    >
      <svg
        width={size}
        height={size}
        style={{ transform: "rotate(-90deg)" }}
        aria-hidden="true"
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--z-border-subtle)"
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={TONE_FILL[tone]}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          style={{
            transition:
              "stroke-dashoffset var(--z-dur-slow) var(--z-ease-standard)",
          }}
        />
      </svg>
      {showLabel && (
        <span
          className="z-num"
          style={{ position: "absolute", fontSize: 10, fontWeight: 600 }}
        >
          {Math.round(clamped)}%
        </span>
      )}
    </span>
  );
}
