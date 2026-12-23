/** @file L2 主内容卡 / L1 内凹槽容器 Card 与分割线 Divider 原语。 */
import type { HTMLAttributes, KeyboardEvent, ReactNode } from "react";

/** Card 组件属性。 */
export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  /** 表面层级：默认 'elevated' (L2 主卡) 或 'recessed' (L1 内凹槽，防卡片套娃)。 */
  readonly surface?: "elevated" | "recessed";
  /** 是否开启可点击悬停抬升与键盘 Enter/Space 触发。 */
  readonly interactive?: boolean;
  /** vault 暗色下是否挂载极细 1px 四角古金微饰（面积 <= 8%）。 */
  readonly ornament?: "none" | "corner";
}

/**
 * 渲染遵循「最多两层视觉嵌套（L0 -> L2 -> L1）」铁律的表面卡片。
 * @param props 层级、交互态与角饰选项。
 * @returns 卡片容器。
 */
export function Card({
  surface = "elevated",
  interactive = false,
  ornament = "none",
  onClick,
  onKeyDown,
  className,
  children,
  ...rest
}: CardProps) {
  const baseClass =
    surface === "recessed"
      ? "z-recessed"
      : interactive
        ? "z-card z-card-interactive z-focusable"
        : "z-card";

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>): void => {
    onKeyDown?.(e);
    if (interactive && onClick && (e.key === "Enter" || e.key === " ")) {
      e.preventDefault();
      onClick(e as unknown as React.MouseEvent<HTMLDivElement>);
    }
  };

  return (
    <div
      role={interactive ? "button" : undefined}
      tabIndex={interactive ? 0 : undefined}
      data-ornament={ornament !== "none" ? ornament : undefined}
      onClick={onClick}
      onKeyDown={handleKeyDown}
      className={className ? `${baseClass} ${className}` : baseClass}
      {...rest}
    >
      {children}
    </div>
  );
}

/** Divider 分割线属性。 */
export interface DividerProps {
  /** 方向，默认 'horizontal'。 */
  readonly orientation?: "horizontal" | "vertical";
  /** 居中内嵌轻量标题。 */
  readonly label?: ReactNode;
}

/** 渲染水平或垂直细分割线。 */
export function Divider({ orientation = "horizontal", label }: DividerProps) {
  if (orientation === "vertical") {
    return (
      <span
        role="separator"
        aria-orientation="vertical"
        style={{
          display: "inline-block",
          width: 1,
          alignSelf: "stretch",
          minHeight: 14,
          background: "var(--z-border-subtle)",
        }}
      />
    );
  }
  if (!label) {
    return (
      <hr
        style={{
          border: 0,
          borderTop: "1px solid var(--z-border-subtle)",
          margin: 0,
          width: "100%",
        }}
      />
    );
  }
  return (
    <div
      role="separator"
      style={{ display: "flex", alignItems: "center", gap: 10 }}
    >
      <span
        style={{ flex: 1, height: 1, background: "var(--z-border-subtle)" }}
      />
      <span
        style={{ fontSize: "var(--z-type-meta)", color: "var(--z-text-3)" }}
      >
        {label}
      </span>
      <span
        style={{ flex: 1, height: 1, background: "var(--z-border-subtle)" }}
      />
    </div>
  );
}
