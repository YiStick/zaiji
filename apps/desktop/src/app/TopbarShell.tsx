/** @file 应用顶栏状态外壳：装配侧栏折叠开关、10 显 9 隐角色切换、主玩星标、语义状态点与原地单读。 */
import { useEffect } from 'react';
import { IconButton, StatusDot, Tooltip } from '@zaiji/ui';
import { AccountSwitcher } from '../features/account-read/components/AccountSwitcher';
import type { useAccountRead } from '../features/account-read/hooks/useAccountRead';
import { AppTopbar } from '../shared/components/AppTopbar';
import { updateAccountIndexState } from '../shared/stores/account-index-store';
import { TopbarRefreshButton } from './components/TopbarRefreshButton';

/** TopbarShell 组件属性。 */
export interface TopbarShellProps {
  /** 从应用名到当前页面的完整面包屑。 */
  readonly breadcrumbs: readonly string[];
  /** 侧栏当前是否处于 68px 图标窄轨折叠态。 */
  readonly sidebarCollapsed: boolean;
  /** 切换侧栏展开或折叠（与快捷键 Ctrl+B 共用）。 */
  readonly onToggleSidebar: () => void;
  /** 当前页面是否展示右侧角色上下文与原地刷新区。 */
  readonly showRoleContext: boolean;
  /** 账号读取控制器。 */
  readonly account: ReturnType<typeof useAccountRead>;
  /** 跳转数据档案读取页回调。 */
  readonly onReading: () => void;
  /** 触发当前角色原地重读回调。 */
  readonly onRereadCurrentRole: () => void;
}

/** 渲染顶栏并同步全局角色索引真源。 */
export function TopbarShell({
  breadcrumbs,
  sidebarCollapsed,
  onToggleSidebar,
  showRoleContext,
  account,
  onReading,
  onRereadCurrentRole,
}: TopbarShellProps) {
  const hasData = Boolean(account.data);
  const readStatus = hasData ? '账号数据已读取' : '尚未读取账号';
  const statusTone = account.historyView ? 'warning' : hasData ? 'success' : 'neutral';

  useEffect(() => {
    const roles = Object.entries(account.snapshots).map(([pidKey, snap]) => ({
      accountKey: `${snap.server_id ?? 0}:${snap.short_id ?? pidKey}`,
      roleName: snap.name ?? `进程 ${pidKey}`,
      serverName: String(snap.server_id ?? ''),
      lastReadAt: snap.captured_at ?? null,
    }));
    const activeSnap =
      account.activePid !== null ? account.snapshots[account.activePid] : undefined;
    const activeKey = activeSnap
      ? `${activeSnap.server_id ?? 0}:${activeSnap.short_id ?? account.activePid}`
      : null;
    updateAccountIndexState({
      activeAccountKey: activeKey,
      starredAccountKey: account.primaryAccountKey,
      roles,
    });
  }, [account.activePid, account.primaryAccountKey, account.snapshots]);

  return (
    <AppTopbar
      leading={
        <Tooltip
          content={sidebarCollapsed ? '展开侧边导航 (Ctrl+B)' : '收起侧边导航 (Ctrl+B)'}
          placement="bottom"
        >
          <IconButton
            size="sm"
            variant="ghost"
            icon={sidebarCollapsed ? 'sidebar-expand' : 'sidebar-collapse'}
            label={sidebarCollapsed ? '展开侧边导航' : '折叠侧边导航'}
            title=""
            aria-expanded={!sidebarCollapsed}
            onClick={onToggleSidebar}
          />
        </Tooltip>
      }
      breadcrumbs={breadcrumbs}
      roleSwitcher={
        showRoleContext ? (
          <AccountSwitcher
            snapshots={account.snapshots}
            activePid={account.activePid}
            primaryAccountKey={account.primaryAccountKey}
            selectAccount={account.selectAccount}
            onTogglePrimaryAccount={account.togglePrimaryAccount}
            onReading={onReading}
          />
        ) : null
      }
      status={
        showRoleContext ? (
          <StatusDot
            tone={statusTone}
            label={account.historyView ? '正在查看历史快照' : readStatus}
          />
        ) : undefined
      }
      actions={
        showRoleContext && hasData ? (
          <TopbarRefreshButton busy={account.busy} onRefresh={onRereadCurrentRole} />
        ) : undefined
      }
    />
  );
}
