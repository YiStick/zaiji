/** @file 三档可折叠应用侧边导航栏 Sidebar（216px 标准 / 176px 紧凑 / 68px 图标轨）。 */
import type { ReactNode } from "react";
import { IconButton } from "../base/IconButton.tsx";
import { NavMenu, type NavMenuItem } from "./NavigationShell.tsx";

/** Sidebar 侧边导航栏属性（216px 标准 / 176px 紧凑 / 68px 图标轨）。 */
export interface SidebarProps<T extends string = string> {
  readonly brandSlot?: ReactNode;
  readonly brandTitle?: ReactNode;
  readonly items: readonly NavMenuItem<T>[];
  readonly activeId: T;
  readonly onSelect: (id: T) => void;
  readonly collapsed: boolean;
  readonly onToggleCollapse: () => void;
  readonly widthMode?: "wide" | "compact";
  readonly footer?: ReactNode;
}

/** 渲染带平滑宽度折叠与底部工具槽的应用侧栏。 */
export function Sidebar<T extends string = string>({
  brandSlot,
  brandTitle = "崽记",
  items,
  activeId,
  onSelect,
  collapsed,
  onToggleCollapse,
  widthMode = "wide",
  footer,
}: SidebarProps<T>) {
  return (
    <aside
      className="z-sidebar"
      data-collapsed={collapsed ? "true" : "false"}
      data-width-mode={widthMode}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: collapsed ? "center" : "space-between",
          gap: 8,
          padding: "14px 12px",
        }}
      >
        {!collapsed && (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              minWidth: 0,
            }}
          >
            {brandSlot}
            <span style={{ fontWeight: 700, fontSize: 15 }}>{brandTitle}</span>
          </div>
        )}
        <IconButton
          label={collapsed ? "展开侧边导航" : "折叠侧边导航"}
          icon={collapsed ? "sidebar-expand" : "sidebar-collapse"}
          size="sm"
          onClick={onToggleCollapse}
        />
      </div>
      <div style={{ flex: 1, overflowY: "auto", padding: "0 8px 12px" }}>
        <NavMenu
          items={items}
          activeId={activeId}
          onSelect={onSelect}
          collapsed={collapsed}
        />
      </div>
      {footer && (
        <div
          style={{
            padding: "10px 12px",
            borderTop: "1px solid var(--z-border-subtle)",
          }}
        >
          {footer}
        </div>
      )}
    </aside>
  );
}
