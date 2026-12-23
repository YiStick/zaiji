/** @file 核心指标横带 MetricStrip 与多步流程指示器 StepTracker。 */
import type { ReactNode } from "react";
import { Badge, type BadgeTone } from "../base/Badge.tsx";
import { Card } from "../base/Card.tsx";
import { UiIcon } from "../icons/UiIcon.tsx";
import { ResponsiveGrid } from "../layout/ResponsiveGrid.tsx";

/** 单个 KPI 指标项配置。 */
export interface MetricItem {
  readonly id: string;
  readonly label: ReactNode;
  /** 主数值（28px/700 等宽数字）。 */
  readonly value: ReactNode;
  /** 右侧单位或分母后缀（如 '/ 15'、'枚'）。 */
  readonly unit?: ReactNode;
  /** 独立状态胶囊增幅或标签（不与主数值黏连）。 */
  readonly deltaText?: ReactNode;
  readonly deltaTone?: BadgeTone;
  readonly footer?: ReactNode;
}

/** MetricStrip 组件属性。 */
export interface MetricStripProps {
  readonly items: readonly MetricItem[];
  readonly ornament?: "none" | "corner";
}

/** 渲染遵循主数与单位/增幅分层规范的 KPI 指标横带。 */
export function MetricStrip({ items, ornament = "none" }: MetricStripProps) {
  return (
    <ResponsiveGrid preset="cards">
      {items.map((item) => (
        <Card
          key={item.id}
          ornament={ornament}
          style={{ display: "flex", flexDirection: "column", gap: 6 }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
            }}
          >
            <span
              style={{
                fontSize: "var(--z-type-meta)",
                color: "var(--z-text-2)",
              }}
            >
              {item.label}
            </span>
            {item.deltaText !== undefined && (
              <Badge tone={item.deltaTone ?? "brand"}>{item.deltaText}</Badge>
            )}
          </div>
          <div style={{ display: "flex", alignItems: "baseline", gap: 6 }}>
            <span
              className="z-num"
              style={{
                fontSize: "var(--z-type-kpi)",
                fontWeight: 700,
                lineHeight: 1.15,
                color: "var(--z-text-1)",
              }}
            >
              {item.value}
            </span>
            {item.unit && (
              <span
                className="z-num"
                style={{
                  fontSize: "var(--z-type-meta)",
                  color: "var(--z-text-3)",
                }}
              >
                {item.unit}
              </span>
            )}
          </div>
          {item.footer && (
            <div
              style={{
                fontSize: "var(--z-type-meta)",
                color: "var(--z-text-3)",
              }}
            >
              {item.footer}
            </div>
          )}
        </Card>
      ))}
    </ResponsiveGrid>
  );
}

/** StepTracker 单步定义。 */
export interface StepTrackerItem {
  readonly id: string;
  readonly title: ReactNode;
  readonly subtitle?: ReactNode;
}

/** StepTracker 组件属性。 */
export interface StepTrackerProps {
  readonly steps: readonly StepTrackerItem[];
  /** 当前激活步骤索引（0 起始）。 */
  readonly currentIndex: number;
  readonly onStepClick?: (index: number) => void;
}

/** 渲染分步向导进度追踪条。 */
export function StepTracker({
  steps,
  currentIndex,
  onStepClick,
}: StepTrackerProps) {
  return (
    <ol
      aria-label="流程步骤"
      style={{
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        gap: 12,
        listStyle: "none",
        margin: 0,
        padding: 0,
      }}
    >
      {steps.map((st, idx) => {
        const done = idx < currentIndex;
        const active = idx === currentIndex;
        return (
          <li
            key={st.id}
            aria-current={active ? "step" : undefined}
            style={{ display: "inline-flex", alignItems: "center", gap: 8 }}
          >
            <button
              type="button"
              disabled={!onStepClick}
              onClick={() => onStepClick?.(idx)}
              className="z-focusable"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                border: 0,
                padding: 0,
                background: "transparent",
                cursor: onStepClick ? "pointer" : "default",
                color: active ? "var(--z-text-1)" : "var(--z-text-2)",
              }}
            >
              <span
                className="z-num"
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: 999,
                  display: "grid",
                  placeItems: "center",
                  fontSize: 12,
                  fontWeight: 700,
                  background: done
                    ? "var(--z-success-bg)"
                    : active
                      ? "var(--z-brand-btn-bg)"
                      : "var(--z-bg-recessed)",
                  color: done
                    ? "var(--z-success-fg)"
                    : active
                      ? "var(--z-text-on-brand)"
                      : "var(--z-text-3)",
                }}
              >
                {done ? <UiIcon name="copied" size="xs" /> : idx + 1}
              </span>
              <span style={{ textAlign: "left" }}>
                <span
                  style={{
                    display: "block",
                    fontSize: "var(--z-type-control)",
                    fontWeight: active ? 600 : 500,
                  }}
                >
                  {st.title}
                </span>
                {st.subtitle && (
                  <span
                    style={{
                      display: "block",
                      fontSize: 11,
                      color: "var(--z-text-3)",
                    }}
                  >
                    {st.subtitle}
                  </span>
                )}
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}
