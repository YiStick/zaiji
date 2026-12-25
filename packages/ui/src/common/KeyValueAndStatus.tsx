/** @file 状态圆点 StatusDot 与严守四态诚实原则的键值列表 KeyValueList。 */
import type { ReactNode } from "react";

/** 状态指示圆点语义色调。 */
export type StatusDotTone =
  "neutral" | "brand" | "success" | "warning" | "danger" | "info";

const DOT_COLORS: Readonly<Record<StatusDotTone, string>> = {
  neutral: "var(--z-text-3)",
  brand: "var(--z-brand-primary)",
  success: "var(--z-success-fg)",
  warning: "var(--z-warning-fg)",
  danger: "var(--z-danger-fg)",
  info: "var(--z-info-fg)",
};

/** StatusDot 组件属性。 */
export interface StatusDotProps {
  readonly tone?: StatusDotTone;
  readonly label?: ReactNode;
}

/** 渲染语义色圆点与伴随状态文本。 */
export function StatusDot({ tone = "neutral", label }: StatusDotProps) {
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        fontSize: "var(--z-type-meta)",
      }}
    >
      <span
        aria-hidden="true"
        style={{
          width: 8,
          height: 8,
          borderRadius: 999,
          background: DOT_COLORS[tone],
          flexShrink: 0,
        }}
      />
      {label && <span style={{ color: "var(--z-text-2)" }}>{label}</span>}
    </span>
  );
}

/** 四态诚实原则下的字段数据就绪态（区分真实 0 / 未读取 / 未知 / 读取失败）。 */
export type HonestDataState = "ready" | "unread" | "unknown" | "failed";

/** KeyValueList 单项定义。 */
export interface KeyValueItem {
  readonly key: string;
  readonly label: ReactNode;
  readonly value?: ReactNode;
  /** 字段诚实状态，默认 'ready'。 */
  readonly state?: HonestDataState;
  /** 是否使用等宽数字排版，默认 true。 */
  readonly numeric?: boolean;
}

/** KeyValueList 组件属性。 */
export interface KeyValueListProps {
  readonly items: readonly KeyValueItem[];
  readonly columns?: 1 | 2;
  /** 右侧值文本对齐方式：默认 'right'（短数值表），长说明文本推荐 'left'。 */
  readonly valueAlign?: "right" | "left";
}

/** 渲染严守四态诚实原则（绝不把未读取伪造为 0）的属性键值表。 */
export function KeyValueList({
  items,
  columns = 1,
  valueAlign = "right",
}: KeyValueListProps) {
  return (
    <dl
      style={{
        display: "grid",
        gridTemplateColumns:
          columns === 2 ? "repeat(2, minmax(0, 1fr))" : "minmax(0, 1fr)",
        gap: "8px 16px",
        margin: 0,
      }}
    >
      {items.map((item) => {
        const st = item.state ?? "ready";
        const displayValue: ReactNode =
          st === "unread" ? (
            <span style={{ color: "var(--z-text-3)" }}>未读取</span>
          ) : st === "unknown" ? (
            <span style={{ color: "var(--z-warning-fg)" }}>未知</span>
          ) : st === "failed" ? (
            <span style={{ color: "var(--z-danger-fg)" }}>读取失败</span>
          ) : (
            item.value
          );

        return (
          <div
            key={item.key}
            style={{
              display: "flex",
              alignItems: "baseline",
              justifyContent: "space-between",
              gap: 12,
              padding: "6px 0",
              borderBottom: "1px solid var(--z-border-subtle)",
              fontSize: "var(--z-type-data)",
            }}
          >
            <dt
              style={{
                color: "var(--z-text-2)",
                flexShrink: 0,
                whiteSpace: "nowrap",
                minWidth: valueAlign === "left" ? "6.25rem" : undefined,
              }}
            >
              {item.label}
            </dt>
            <dd
              className={item.numeric !== false ? "z-num" : undefined}
              style={{
                margin: 0,
                minWidth: 0,
                flex: valueAlign === "left" ? "1 1 0" : undefined,
                fontWeight: item.numeric !== false ? 600 : 500,
                textAlign: valueAlign,
                lineHeight: 1.5,
                overflowWrap: "anywhere",
                color: "var(--z-text-1)",
              }}
            >
              {displayValue}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
