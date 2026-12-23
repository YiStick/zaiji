/** @file 统一全站 23 页顶头高度、统计胶囊与主操作区的 PageHeader 布局原语。 */
import type { ReactNode } from "react";

/** 页面顶头三种标准形态。 */
export type PageHeaderVariant = "integrated" | "compact" | "studio-bar";

/** PageHeader 组件属性。 */
export interface PageHeaderProps {
  /** 页面主标题（全页唯一 h1）。 */
  readonly title: ReactNode;
  /** 可选副标题或范围说明（studio-bar 紧凑模式下建议省略以保 52px 单行）。 */
  readonly subtitle?: ReactNode;
  /** 标题右侧紧邻的统计胶囊槽位。 */
  readonly meta?: ReactNode;
  /** 顶头右侧主 CTA 与辅助动作槽位。 */
  readonly actions?: ReactNode;
  /** 顶头布局变体，默认 'integrated'。 */
  readonly variant?: PageHeaderVariant;
  /** 附加类名。 */
  readonly className?: string;
}

/**
 * 渲染遵循 4 类页面骨架（含 studio 52px 紧凑操作顶条）的标准页头。
 * @param props 标题、副标题、统计胶囊与右侧动作。
 * @returns header 元素。
 */
export function PageHeader({
  title,
  subtitle,
  meta,
  actions,
  variant = "integrated",
  className,
}: PageHeaderProps) {
  const isStudio = variant === "studio-bar";
  const titleFontSize = isStudio
    ? "var(--z-type-studio)"
    : variant === "compact"
      ? "1.375rem"
      : "var(--z-type-page)";

  return (
    <header
      data-variant={variant}
      className={className ? `z-page-header ${className}` : "z-page-header"}
    >
      <div
        style={{
          minWidth: 0,
          display: "flex",
          flexDirection: "column",
          gap: 4,
        }}
      >
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            gap: 10,
          }}
        >
          <h1
            style={{
              margin: 0,
              fontSize: titleFontSize,
              fontWeight: 700,
              lineHeight: 1.3,
              color: "var(--z-text-1)",
            }}
          >
            {title}
          </h1>
          {meta && (
            <div
              style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
            >
              {meta}
            </div>
          )}
        </div>
        {subtitle && !isStudio && (
          <p
            style={{
              margin: 0,
              maxWidth: "60ch",
              fontSize: "var(--z-type-body)",
              color: "var(--z-text-2)",
            }}
          >
            {subtitle}
          </p>
        )}
      </div>
      {actions && (
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            gap: 8,
          }}
        >
          {actions}
        </div>
      )}
    </header>
  );
}
