/** @file 支持分组与多级展开子菜单的导航列表原语 NavMenu（底层复用 NavItemButton）。 */
import { useState, type ReactNode } from "react";
import { Tooltip } from "../base/Tooltip.tsx";
import { NavFlyoutMenu } from "./NavFlyoutMenu.tsx";
import { NavItemButton } from "./NavItemButton.tsx";

/** 导航菜单单项配置（支持多级展开子项）。 */
export interface NavMenuItem<T extends string = string> {
  readonly id: T;
  readonly label: string;
  readonly icon: ReactNode;
  readonly group?: string;
  readonly badge?: ReactNode;
  readonly children?: readonly NavMenuItem<T>[];
}

/** NavMenu 组件属性。 */
export interface NavMenuProps<T extends string = string> {
  readonly items: readonly NavMenuItem<T>[];
  readonly activeId: T;
  readonly onSelect: (id: T) => void;
  /** 是否处于 68px 纯图标折叠轨模式。 */
  readonly collapsed?: boolean;
}

/** 渲染分组与多级可折叠导航列表（折叠态分组弹出右侧浮层子菜单，叶子项挂载满宽右侧 Tooltip）。 */
export function NavMenu<T extends string = string>({
  items,
  activeId,
  onSelect,
  collapsed = false,
}: NavMenuProps<T>) {
  const [openGroups, setOpenGroups] = useState<ReadonlySet<string>>(() => {
    const init = new Set<string>();
    for (const it of items) {
      if (it.children?.length) init.add(it.id);
    }
    return init;
  });

  const toggleGroup = (id: string): void => {
    setOpenGroups((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  let lastGroup: string | undefined;

  return (
    <nav
      aria-label="主导航菜单"
      style={{ display: "flex", flexDirection: "column", gap: 3 }}
    >
      {items.map((item) => {
        const showGroupHeader =
          !collapsed && item.group && item.group !== lastGroup;
        lastGroup = item.group;
        const hasChildren = Boolean(item.children && item.children.length > 0);
        const childActive = Boolean(
          item.children?.some((ch) => ch.id === activeId),
        );
        const active = item.id === activeId || (collapsed && childActive);
        const isExpanded = openGroups.has(item.id) || childActive;

        const handleClick = (): void => {
          if (hasChildren) {
            if (!collapsed) toggleGroup(item.id);
            return;
          }
          onSelect(item.id);
        };

        const trailingNode =
          item.badge !== undefined || hasChildren ? (
            <span
              style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
            >
              {item.badge !== undefined && (
                <span
                  className="z-num"
                  style={{
                    fontSize: "var(--z-type-badge)",
                    color:
                      active && !hasChildren ? "inherit" : "var(--z-text-3)",
                  }}
                >
                  {item.badge}
                </span>
              )}
              {hasChildren && (
                <span
                  aria-hidden="true"
                  style={{
                    fontSize: "var(--z-type-meta)",
                    color: "var(--z-text-3)",
                    transform: isExpanded ? "rotate(90deg)" : "none",
                    transition:
                      "transform var(--z-dur-fast) var(--z-ease-standard)",
                  }}
                >
                  ›
                </span>
              )}
            </span>
          ) : undefined;

        const buttonActive = hasChildren
          ? collapsed && childActive
          : item.id === activeId;

        const buttonNode = (
          <NavItemButton
            active={buttonActive}
            collapsed={collapsed}
            icon={item.icon}
            trailing={trailingNode}
            aria-expanded={hasChildren && !collapsed ? isExpanded : undefined}
            aria-label={collapsed ? item.label : undefined}
            onClick={handleClick}
            style={!collapsed && childActive ? { fontWeight: 600 } : undefined}
          >
            {item.label}
          </NavItemButton>
        );

        return (
          <div key={item.id}>
            {showGroupHeader && (
              <div
                style={{
                  padding: "10px 12px 4px",
                  fontSize: 11,
                  fontWeight: 600,
                  color: "var(--z-text-3)",
                }}
              >
                {item.group}
              </div>
            )}
            {collapsed ? (
              hasChildren ? (
                <NavFlyoutMenu
                  label={item.label}
                  items={item.children!.map((child) => ({
                    id: child.id,
                    label: child.label,
                    icon: child.icon,
                    active: child.id === activeId,
                  }))}
                  onSelect={(childId) => onSelect(childId as T)}
                >
                  {buttonNode}
                </NavFlyoutMenu>
              ) : (
                <Tooltip content={item.label} placement="right" fullWidth>
                  {buttonNode}
                </Tooltip>
              )
            ) : (
              buttonNode
            )}
            {hasChildren && !collapsed && isExpanded && (
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: 2,
                  paddingLeft: 16,
                  marginTop: 2,
                }}
              >
                {item.children!.map((child) => (
                  <NavItemButton
                    key={child.id}
                    level="sub"
                    active={child.id === activeId}
                    icon={child.icon}
                    onClick={() => onSelect(child.id)}
                  >
                    {child.label}
                  </NavItemButton>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </nav>
  );
}
