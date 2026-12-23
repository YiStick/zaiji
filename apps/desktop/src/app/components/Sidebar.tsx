/**
 * @file 主导航与品牌侧栏：支持展开（216px）与图标窄轨（68px）折叠、收起态提示与漫游导览入口。
 */
import { Badge, IconButton, NavItemButton, Tooltip } from '@zaiji/ui';
import { navigation, navigationGroups } from '../navigation';
import { NavigationGroup } from './NavigationGroup';
import { NavigationIcon } from './NavigationIcon';

/** Sidebar 的输入与交互契约，各字段保留业务说明。 */
export interface SidebarProps {
  /** 当前页面编号。 */
  readonly section: string;
  /** 切换当前页面。 */
  readonly setSection: (section: string) => void;
  /** 是否折叠为 68px 图标窄轨。 */
  readonly collapsed?: boolean;
  /** 启动全窗漫游式引导回调。 */
  readonly onStartTour?: () => void;
  /** 是否检测到新版本更新（在帮助导航项展示醒目徽标）。 */
  readonly hasUpdate?: boolean;
  /** 检测到的新版本号。 */
  readonly updateVersion?: string | null;
}

/**
 * 显示应用主导航侧栏。
 * @param props 当前页面编号、折叠状态与导航回调。
 * @returns 导航侧栏。
 */
export function Sidebar({
  section,
  setSection,
  collapsed = false,
  onStartTour,
  hasUpdate = false,
  updateVersion = null,
}: SidebarProps) {
  const brandMark = (
    <div className="brand-mark brand-icon" aria-hidden="true">
      <img
        src="/assets/branding/pingan-zai-mark.png?v=9"
        srcSet="/assets/branding/sizes/42x42.png?v=9 42w, /assets/branding/sizes/64x64.png?v=9 64w, /assets/branding/sizes/84x84.png?v=9 84w, /assets/branding/sizes/126x126.png?v=9 126w"
        sizes="34px"
        alt=""
        width="34"
        height="34"
      />
    </div>
  );

  return (
    <aside
      id="z-shell-sidebar"
      className="sidebar z-sidebar-shell"
      data-collapsed={collapsed ? 'true' : 'false'}
    >
      <div className="brand">
        {collapsed ? (
          <Tooltip content="崽记" placement="right">
            {brandMark}
          </Tooltip>
        ) : (
          <>
            {brandMark}
            <div className="brand-copy" style={{ flex: 1, minWidth: 0 }}>
              <strong>崽记</strong>
              <small>ZAI JI</small>
            </div>
          </>
        )}
      </div>
      <nav aria-label="主菜单">
        {navigation.map((item) => {
          if (navigationGroups[item.id]) {
            return (
              <NavigationGroup
                key={item.id}
                item={item}
                pages={navigationGroups[item.id]}
                section={section}
                setSection={setSection}
                collapsed={collapsed}
              />
            );
          }
          const showUpdateBadge = item.id === 'help' && hasUpdate;
          const tooltipText = showUpdateBadge
            ? `${item.name} · 发现新版本${updateVersion ? ` v${updateVersion}` : ''}`
            : item.name;
          const navBtn = (
            <NavItemButton
              key={item.id}
              level="primary"
              active={section === item.id}
              collapsed={collapsed}
              icon={
                <span className="nav-icon">
                  <NavigationIcon name={item.icon} />
                </span>
              }
              trailing={showUpdateBadge ? <Badge tone="info">新版本</Badge> : undefined}
              aria-label={item.name}
              title={collapsed ? undefined : tooltipText}
              onClick={() => setSection(item.id)}
            >
              {item.name}
            </NavItemButton>
          );
          return collapsed ? (
            <Tooltip key={item.id} content={tooltipText} placement="right" fullWidth>
              {navBtn}
            </Tooltip>
          ) : (
            navBtn
          );
        })}
      </nav>
      <div className="sidebar-footer">
        {onStartTour ? (
          <IconButton
            size="sm"
            variant="ghost"
            icon="book-open"
            label="启动界面漫游导览"
            onClick={onStartTour}
          />
        ) : (
          <div className="footer-seal" aria-hidden="true">
            ✦
          </div>
        )}
        {!collapsed && (
          <div className="sidebar-footer-copy" style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 600, color: 'var(--z-text-1)' }}>崽记</div>
            <small>每一段羁绊，都值得珍藏</small>
          </div>
        )}
      </div>
    </aside>
  );
}
