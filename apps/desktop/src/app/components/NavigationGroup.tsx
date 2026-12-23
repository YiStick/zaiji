/** @file 渲染可展开的主菜单分组：展开态手风琴子菜单，折叠态切换为右侧 Portal 浮层 NavFlyoutMenu。 */
import { useEffect, useState } from 'react';
import { NavFlyoutMenu, NavItemButton } from '@zaiji/ui';
import type { NavigationItem } from '../navigation';
import { NavigationIcon } from './NavigationIcon';

/** NavigationGroup 的输入与交互契约，各字段保留业务说明。 */
interface NavigationGroupProps {
  /** 主菜单分组及其子页面。 */
  readonly item: NavigationItem;
  readonly pages: readonly NavigationItem[];
  /** 当前页面编号。 */
  readonly section: string;
  /** 选择子页面。 */
  readonly setSection: (section: string) => void;
  /** 侧栏是否处于 68px 图标窄轨模式。 */
  readonly collapsed?: boolean;
}

/**
 * 渲染主菜单分组：展开态点击切换内联子菜单，折叠态通过右侧浮层子菜单选页。
 * @param props 分组资料、子页面与当前导航操作。
 * @returns 可展开或浮层弹出的导航分组。
 */
export function NavigationGroup({
  item,
  pages,
  section,
  setSection,
  collapsed = false,
}: NavigationGroupProps) {
  /** active 标记当前页面是否属于该分组，open 允许展开态手动收起。 */
  const active = pages.some((page) => page.id === section);
  const [open, setOpen] = useState(active);
  /** 外部快捷入口切换子页面时自动展开对应分组。 */
  useEffect(() => {
    if (active) setOpen(true);
  }, [active, section]);

  const groupBtn = (
    <NavItemButton
      level="primary"
      active={collapsed ? active : active && !open}
      collapsed={collapsed}
      className={active ? 'nav-parent-active' : undefined}
      icon={
        <span className="nav-icon">
          <NavigationIcon name={item.icon} />
        </span>
      }
      trailing={
        <span className="nav-submenu-arrow" aria-hidden="true">
          <NavigationIcon name="chevron" />
        </span>
      }
      aria-label={item.name}
      title={collapsed ? undefined : item.name}
      aria-expanded={collapsed ? undefined : open}
      aria-controls={collapsed ? undefined : `${item.id}-submenu`}
      onClick={collapsed ? undefined : () => setOpen((previous) => !previous)}
    >
      {item.name}
    </NavItemButton>
  );

  if (collapsed) {
    return (
      <div>
        <NavFlyoutMenu
          label={item.name}
          items={pages.map((page) => ({
            id: page.id,
            label: page.name,
            icon: (
              <span className="nav-subicon">
                <NavigationIcon name={page.icon} />
              </span>
            ),
            active: section === page.id,
          }))}
          onSelect={setSection}
        >
          {groupBtn}
        </NavFlyoutMenu>
      </div>
    );
  }

  return (
    <div>
      {groupBtn}
      {open && (
        <div id={`${item.id}-submenu`} className="nav-submenu">
          {pages.map((page) => (
            <NavItemButton
              key={page.id}
              level="sub"
              active={section === page.id}
              icon={
                <span className="nav-subicon">
                  <NavigationIcon name={page.icon} />
                </span>
              }
              aria-label={page.name}
              title={page.name}
              onClick={() => setSection(page.id)}
            >
              {page.name}
            </NavItemButton>
          ))}
        </div>
      )}
    </div>
  );
}
