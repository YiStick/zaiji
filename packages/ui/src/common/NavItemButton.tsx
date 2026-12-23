/** @file 侧边导航专用左对齐按钮原语 NavItemButton（彻底隔离 .z-btn 居中样式，支持主项/子项/折叠态）。 */
import type { ButtonHTMLAttributes, ReactNode, Ref } from "react";

/** 导航项层级：一级主项或二级展开子项。 */
export type NavItemLevel = "primary" | "sub";

/** NavItemButton 组件属性。 */
export interface NavItemButtonProps extends Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  "type"
> {
  /** React 19 原生按钮引用透传。 */
  readonly ref?: Ref<HTMLButtonElement>;
  /** 是否为当前激活项（同步挂载 data-active，并在非展开分组时挂载 aria-current="page"）。 */
  readonly active?: boolean;
  /** 导航层级，默认 'primary'。 */
  readonly level?: NavItemLevel;
  /** 左侧图标插槽。 */
  readonly icon?: ReactNode;
  /** 右侧尾缀插槽（如计数角标或子菜单折叠箭头）。 */
  readonly trailing?: ReactNode;
  /** 是否处于 68px 图标窄轨折叠态（折叠时隐藏文案与尾缀并居中图标）。 */
  readonly collapsed?: boolean;
}

/**
 * 渲染侧边栏专用导航按钮，采用 .z-nav-item / .z-nav-subitem 类名严格左对齐并呈现高辨识度选中态。
 * @param props 激活态、层级、图标、尾缀、折叠态及原生 button 属性。
 * @returns 原生 button 导航节点。
 */
export function NavItemButton({
  ref,
  active = false,
  level = "primary",
  icon,
  trailing,
  collapsed = false,
  className,
  children,
  "aria-current": ariaCurrent,
  "aria-expanded": ariaExpanded,
  ...rest
}: NavItemButtonProps) {
  const classes = [
    "z-nav-item",
    level === "sub" ? "z-nav-subitem" : "",
    "z-focusable",
    className ?? "",
  ]
    .filter(Boolean)
    .join(" ");

  const resolvedCurrent =
    ariaCurrent !== undefined
      ? ariaCurrent
      : active && ariaExpanded === undefined
        ? "page"
        : undefined;

  return (
    <button
      ref={ref}
      type="button"
      data-active={active ? "true" : undefined}
      data-level={level}
      data-collapsed={collapsed ? "true" : undefined}
      aria-current={resolvedCurrent}
      aria-expanded={ariaExpanded}
      className={classes}
      {...rest}
    >
      {icon !== undefined && <span className="z-nav-item-icon">{icon}</span>}
      {!collapsed && children !== undefined && (
        <span className="z-nav-item-label">{children}</span>
      )}
      {!collapsed && trailing !== undefined && (
        <span className="z-nav-item-trailing">{trailing}</span>
      )}
    </button>
  );
}
