/** @file 六语义色胶囊徽章 Badge、方印 Stamp 与可交互筛选芯片 FilterChip 原语。 */
import type { CSSProperties, ReactNode } from "react";
import { UiIcon } from "../icons/UiIcon.tsx";

/** 七种语义色调标识（含独立过 WCAG 校准的 accent 点缀通道）。 */
export type BadgeTone =
  "neutral" | "brand" | "accent" | "success" | "warning" | "danger" | "info";

const TONE_STYLES: Readonly<Record<BadgeTone, CSSProperties>> = {
  neutral: {
    background: "var(--z-bg-recessed)",
    color: "var(--z-text-2)",
    borderColor: "var(--z-border-subtle)",
  },
  brand: {
    background: "var(--z-brand-soft-bg)",
    color: "var(--z-brand-primary)",
    borderColor: "var(--z-brand-soft-border)",
  },
  accent: {
    background: "var(--z-accent-soft-bg)",
    color: "var(--z-accent-fg)",
    borderColor: "var(--z-accent-soft-border)",
  },
  success: {
    background: "var(--z-success-bg)",
    color: "var(--z-success-fg)",
    borderColor: "var(--z-success-bd)",
  },
  warning: {
    background: "var(--z-warning-bg)",
    color: "var(--z-warning-fg)",
    borderColor: "var(--z-warning-bd)",
  },
  danger: {
    background: "var(--z-danger-bg)",
    color: "var(--z-danger-fg)",
    borderColor: "var(--z-danger-bd)",
  },
  info: {
    background: "var(--z-info-bg)",
    color: "var(--z-info-fg)",
    borderColor: "var(--z-info-bd)",
  },
};

/** Badge 组件属性。 */
export interface BadgeProps {
  readonly tone?: BadgeTone;
  readonly children: ReactNode;
  readonly className?: string;
}

/** 渲染语义色胶囊徽章。 */
export function Badge({ tone = "neutral", children, className }: BadgeProps) {
  return (
    <span
      className={className ? `z-badge z-num ${className}` : "z-badge z-num"}
      style={TONE_STYLES[tone]}
    >
      {children}
    </span>
  );
}

/** Stamp 和风印章/贴纸徽标属性。 */
export interface StampProps {
  readonly tone?: BadgeTone;
  readonly children: ReactNode;
  readonly className?: string;
}

/** 渲染克制方印/手账贴纸强调微标。 */
export function Stamp({ tone = "brand", children, className }: StampProps) {
  return (
    <span
      className={
        className ? `z-badge z-stamp-font ${className}` : "z-badge z-stamp-font"
      }
      style={{
        ...TONE_STYLES[tone],
        borderRadius: 5,
        letterSpacing: "0.04em",
      }}
    >
      {children}
    </span>
  );
}

/** FilterChip 可切换或移除的筛选芯片属性。 */
export interface FilterChipProps {
  readonly active?: boolean;
  readonly onToggle?: () => void;
  readonly onRemove?: () => void;
  readonly count?: number;
  readonly children: ReactNode;
}

/** 渲染带计数与可选清除按钮的筛选芯片。 */
export function FilterChip({
  active = false,
  onToggle,
  onRemove,
  count,
  children,
}: FilterChipProps) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 2 }}>
      <button
        type="button"
        aria-pressed={active}
        onClick={onToggle}
        className="z-chip z-focusable"
      >
        <span className="z-chip-label">{children}</span>
        {count !== undefined && (
          <span className="z-num z-chip-count">{count}</span>
        )}
      </button>
      {onRemove && (
        <button
          type="button"
          aria-label="移除筛选条件"
          onClick={onRemove}
          className="z-focusable"
          style={{
            border: 0,
            background: "transparent",
            color: "var(--z-text-3)",
            cursor: "pointer",
            padding: 2,
            display: "inline-flex",
          }}
        >
          <UiIcon name="close" size="xs" />
        </button>
      )}
    </span>
  );
}
