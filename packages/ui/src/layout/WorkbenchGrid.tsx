/** @file 顶部通栏与下方响应式多列配装/工作台网格骨架原语 WorkbenchGrid（基于 @container page 降列）。 */
import type { ReactNode } from "react";
import "../styles/layout-workbench.css";

/** 工作台下方多列网格的列宽比例预设。 */
export type WorkbenchGridColumns = "weighted-3" | "equal-3" | "equal-2";

/** WorkbenchGrid 组件属性。 */
export interface WorkbenchGridProps {
  /** 可选顶部全宽横排配置带（例如式神基础面板行或整队配速轴）。 */
  readonly headerBand?: ReactNode;
  /** 下方多列网格比例预设，默认 'weighted-3'（0.9fr : 1.15fr : 1.02fr）。 */
  readonly columns?: WorkbenchGridColumns;
  /** 三列在中屏退化为两列时是否让第三列自动铺满整行，默认 true。 */
  readonly spanLastOnTwoCol?: boolean;
  /** 可选根容器无障碍区域名称。 */
  readonly ariaLabel?: string;
  /** 根容器附加类名。 */
  readonly className?: string;
  /** 顶部通栏附加类名。 */
  readonly headerClassName?: string;
  /** 多列容器附加类名。 */
  readonly columnsClassName?: string;
  /** 下方多列卡片子项。 */
  readonly children: ReactNode;
}

/**
 * 渲染「顶部全宽横栏 + 下方自适应多列」工作台布局骨架。
 * @param props 顶部通栏、列宽比例预设与多列内容。
 * @returns 响应式工作台布局容器。
 */
export function WorkbenchGrid({
  headerBand,
  columns = "weighted-3",
  spanLastOnTwoCol = true,
  ariaLabel,
  className,
  headerClassName,
  columnsClassName,
  children,
}: WorkbenchGridProps) {
  const rootClass = className
    ? `z-workbench-grid ${className}`
    : "z-workbench-grid";
  const headerClass = headerClassName
    ? `z-workbench-header-band ${headerClassName}`
    : "z-workbench-header-band";
  const colsClass = columnsClassName
    ? `z-workbench-columns ${columnsClassName}`
    : "z-workbench-columns";

  return (
    <div
      className={rootClass}
      role={ariaLabel ? "region" : undefined}
      aria-label={ariaLabel}
    >
      {headerBand && <div className={headerClass}>{headerBand}</div>}
      <div
        className={colsClass}
        data-columns={columns}
        data-span-last={spanLastOnTwoCol ? "true" : "false"}
      >
        {children}
      </div>
    </div>
  );
}
