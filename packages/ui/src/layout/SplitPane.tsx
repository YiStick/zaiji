/** @file 基于 @container page 自动折行且保持键盘焦点顺序的 SplitPane 双栏布局原语。 */
import type { ReactNode } from "react";
import {
  PAGE_SKELETON_SPECS,
  type PageSkeletonKind,
} from "../tokens/layout-tokens.ts";

/** 双栏比例预设类型。 */
export type SplitPanePreset = "42-58" | "sidebar-240" | "56-44";

/** SplitPane 组件属性。 */
export interface SplitPaneProps {
  /** 栏宽预设比例，默认 '42-58'（左参数列 42% / 右结果列 58%）。 */
  readonly preset?: SplitPanePreset;
  /** 主列/左列节点（窄容器下排在上方，保持 DOM 与 Tab 顺序一致）。 */
  readonly primary: ReactNode;
  /** 辅列/右列节点（窄容器下折行至下方）。 */
  readonly secondary: ReactNode;
  /** 附加类名。 */
  readonly className?: string;
}

/**
 * 渲染响应式主从双栏容器。
 * @param props 预设比例与左右两栏内容。
 * @returns 双栏网格节点。
 */
export function SplitPane({
  preset = "42-58",
  primary,
  secondary,
  className,
}: SplitPaneProps) {
  return (
    <div
      data-preset={preset}
      className={className ? `z-split-pane ${className}` : "z-split-pane"}
    >
      <div>{primary}</div>
      <div>{secondary}</div>
    </div>
  );
}

/** PageContainer 页面骨架根容器属性（挂载 container-name: page 与最大宽度）。 */
export interface PageContainerProps {
  /** 绑定的四类标准页面骨架，默认 'dashboard'。 */
  readonly skeleton?: PageSkeletonKind;
  /** 是否开启全出血铺满模式（解除 maxWidth 限制并填满主视口高度，适用于全屏地图/画布页），默认 false。 */
  readonly fullBleed?: boolean;
  readonly className?: string;
  readonly children: ReactNode;
}

/** 渲染声明 @container page 查询上下文的标准页面宽度容器。 */
export function PageContainer({
  skeleton = "dashboard",
  fullBleed = false,
  className,
  children,
}: PageContainerProps) {
  const { maxWidthPx } = PAGE_SKELETON_SPECS[skeleton];
  return (
    <section
      data-skeleton={skeleton}
      data-full-bleed={fullBleed ? "true" : undefined}
      className={
        className ? `z-page-container ${className}` : "z-page-container"
      }
      style={fullBleed ? undefined : { maxWidth: maxWidthPx }}
    >
      {children}
    </section>
  );
}
