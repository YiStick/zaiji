/** @file 统一全站页面顶头紧凑单行高度、问号悬浮说明、统计胶囊与主操作区的 PageHeader 布局原语。 */
import type { ReactNode } from "react";
import { HelpTooltip } from "../common/HelpTooltip.tsx";

/** 页面顶头三种标准形态。 */
export type PageHeaderVariant = "integrated" | "compact" | "studio-bar";

/** 页头标题旁的悬浮说明配置，用于将多行描述收拢至问号气泡以释放首屏空间。 */
export interface PageHeaderHelp {
  /** 问号按钮无障碍标签。 */
  readonly label: string;
  /** 可选气泡标题。 */
  readonly title?: ReactNode;
  /** 气泡分段正文。 */
  readonly lines: readonly ReactNode[];
  /** 可选气泡最大宽度，默认 320px。 */
  readonly maxWidth?: number;
}

/** PageHeader 组件属性。 */
export interface PageHeaderProps {
  /** 页面主标题（全页唯一 h1）。 */
  readonly title: ReactNode;
  /** 可选副标题或范围说明（提供 help 或 studio-bar 紧凑模式下自动省略以锁定单行高度）。 */
  readonly subtitle?: ReactNode;
  /** 可选标题旁问号悬浮说明气泡。 */
  readonly help?: PageHeaderHelp;
  /** 标题右侧紧邻的统计胶囊槽位。 */
  readonly meta?: ReactNode;
  /** 顶头右侧主 CTA 与辅助动作槽位。 */
  readonly actions?: ReactNode;
  /** 顶头布局变体，默认 'compact'。 */
  readonly variant?: PageHeaderVariant;
  /** 附加类名。 */
  readonly className?: string;
}

/**
 * 渲染遵循全站紧凑单行规范的标准页头：左侧标题 + 问号说明 + 胶囊，右侧操作区。
 * @param props 标题、悬浮说明、副标题、统计胶囊与右侧动作。
 * @returns header 元素。
 */
export function PageHeader({
  title,
  subtitle,
  help,
  meta,
  actions,
  variant = "compact",
  className,
}: PageHeaderProps) {
  const isStudio = variant === "studio-bar";
  const hasHelp = Boolean(help && help.lines.length > 0);
  const showSubtitle = Boolean(subtitle && !isStudio && !hasHelp);

  return (
    <header
      data-variant={variant}
      className={className ? `z-page-header ${className}` : "z-page-header"}
    >
      <div className="z-page-header-main">
        <div className="z-page-header-title-row">
          <h1 className="z-page-header-title">{title}</h1>
          {hasHelp && help && (
            <HelpTooltip
              label={help.label}
              title={help.title}
              lines={help.lines}
              placement="bottom"
              maxWidth={help.maxWidth ?? 320}
            />
          )}
          {meta && <div className="z-page-header-meta">{meta}</div>}
        </div>
        {showSubtitle && <p className="z-page-header-subtitle">{subtitle}</p>}
      </div>
      {actions && <div className="z-page-header-actions">{actions}</div>}
    </header>
  );
}
