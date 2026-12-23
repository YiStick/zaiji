/** @file 全子项强制 min-width:0 防溢出的自适应网格布局原语。 */
import type { ReactNode } from "react";

/** 响应式网格列数预设。 */
export type ResponsiveGridPreset = "dense" | "cards" | "cards-wide" | "two-col";

/** ResponsiveGrid 组件属性。 */
export interface ResponsiveGridProps {
  /** 列数阶梯预设，默认 'cards' (4->3->2->1)。 */
  readonly preset?: ResponsiveGridPreset;
  /** 附加类名。 */
  readonly className?: string;
  /** 网格子项。 */
  readonly children: ReactNode;
}

/**
 * 渲染随 @container page 实测宽度平滑降列的自适应网格。
 * @param props 列数预设与子项。
 * @returns 网格容器。
 */
export function ResponsiveGrid({
  preset = "cards",
  className,
  children,
}: ResponsiveGridProps) {
  return (
    <div
      data-preset={preset}
      className={className ? `z-grid ${className}` : "z-grid"}
    >
      {children}
    </div>
  );
}
