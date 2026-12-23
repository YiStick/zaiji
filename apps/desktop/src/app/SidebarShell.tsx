/** @file 应用侧栏状态外壳：管理侧栏折叠持久化与漫游式导览重播触发。 */
import { Sidebar } from './components/Sidebar';

/** 侧栏折叠偏好的本地存储键。 */
export const SIDEBAR_COLLAPSED_STORAGE_KEY = 'zaiji.sidebar-collapsed-v2';

/** 读取本机保存的侧栏折叠状态。 */
export function readSidebarCollapsed(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return localStorage.getItem(SIDEBAR_COLLAPSED_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

/** 写入本机侧栏折叠状态。 */
export function writeSidebarCollapsed(collapsed: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(SIDEBAR_COLLAPSED_STORAGE_KEY, collapsed ? 'true' : 'false');
  } catch {
    /* 存储受限时保持会话内折叠状态。 */
  }
}

/** SidebarShell 属性契约。 */
export interface SidebarShellProps {
  /** 当前页面编号。 */
  readonly section: string;
  /** 切换当前页面回调。 */
  readonly setSection: (section: string) => void;
  /** 侧栏是否处于 68px 图标窄轨折叠态。 */
  readonly collapsed: boolean;
  /** 启动漫游式导览回调。 */
  readonly onStartTour: () => void;
  /** 是否检测到可安装的客户端新版本。 */
  readonly hasUpdate?: boolean;
  /** 可用新版本号。 */
  readonly updateVersion?: string | null;
}

/** 渲染带持久化折叠与漫游引导触发的主窗口侧栏。 */
export function SidebarShell({
  section,
  setSection,
  collapsed,
  onStartTour,
  hasUpdate,
  updateVersion,
}: SidebarShellProps) {
  return (
    <Sidebar
      section={section}
      setSection={setSection}
      collapsed={collapsed}
      onStartTour={onStartTour}
      hasUpdate={hasUpdate}
      updateVersion={updateVersion}
    />
  );
}
