/** @file 应用共用顶栏，将面包屑、当前角色和全局状态按同一顺序排版。 */
import { useRef } from 'react';
import type { ReactNode } from 'react';
import { useTopbarHeight } from '../hooks/useTopbarHeight';

/** 顶栏不读取导航或角色数据，由应用组合层提供展示插槽。 */
interface AppTopbarProps {
  /** 顶栏最左侧前置操作区（如侧栏折叠开关），位于面包屑之前。 */
  readonly leading?: ReactNode;
  /** 从应用名称到当前页面的完整面包屑。 */
  readonly breadcrumbs: readonly string[];
  /** 公共角色切换入口，位于面包屑右侧；非角色相关页面可省略或传空。 */
  readonly roleSwitcher?: ReactNode;
  /** 读取或历史查看等可选全局状态。 */
  readonly status?: ReactNode;
  /** 原地更新数据或预览设置等可选的全局操作。 */
  readonly actions?: ReactNode;
}

/** 展示应用顶栏。@param props 前置操作、面包屑、角色入口与辅助插槽。@returns 可换行并同步实际高度的顶栏。 */
export function AppTopbar({ leading, breadcrumbs, roleSwitcher, status, actions }: AppTopbarProps) {
  /** header 指向实际顶栏，为下面的停靠区提供正确偏移。 */
  const header = useRef<HTMLElement>(null);
  useTopbarHeight(header);
  /** hasContext 在右侧所有插槽均为空时省略容器，避免静态页右侧留出多余空白。 */
  const hasContext = Boolean(roleSwitcher || status || actions);
  return (
    <header ref={header} id="z-shell-topbar" className="topbar app-topbar" aria-label="应用顶栏">
      <div className="app-topbar-left">
        {leading && <div className="app-topbar-leading">{leading}</div>}
        <nav className="app-breadcrumbs" aria-label="面包屑">
          <ol>
            {breadcrumbs.map((label, index) => (
              <li
                key={`${index}:${label}`}
                aria-current={index === breadcrumbs.length - 1 ? 'page' : undefined}
              >
                {index > 0 && (
                  <span className="breadcrumb-divider" aria-hidden="true">
                    /
                  </span>
                )}
                <span className={index === breadcrumbs.length - 1 ? undefined : 'breadcrumb'}>
                  {label}
                </span>
              </li>
            ))}
          </ol>
        </nav>
      </div>
      {hasContext && (
        <div className="app-topbar-context">
          {roleSwitcher}
          {status && <div className="top-status">{status}</div>}
          {actions && <div className="app-topbar-actions">{actions}</div>}
        </div>
      )}
    </header>
  );
}
