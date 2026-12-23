/** @file 主窗口应用外壳衍生状态、面包屑、侧栏折叠与意图订阅 Hook。 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { useAccountRead } from '../features/account-read/hooks/useAccountRead';
import type { MultiAccount } from '../features/multi-launch/model/multi-account-types';
import { readStartupPage } from '../features/settings/startup-page';
import { knownRoleIdentities, supplementOriginalServers } from '../shared/identity/role-identity';
import { subscribeClientIntent } from '../shared/stores/window-intent-bus';
import { navigation, navigationGroups } from './navigation';
import { readSidebarCollapsed, writeSidebarCollapsed } from './SidebarShell';
import { useBindingNoticeRequest } from './useBindingNoticeRequest';
import { useGlobalShortcuts } from './useGlobalShortcuts';
import { useWorkbenchRequest } from './useWorkbenchRequest';

const allGroupedPages = Object.values(navigationGroups).flat();

/** useAppShellState 输入参数。 */
export interface UseAppShellStateInput {
  readonly account: ReturnType<typeof useAccountRead>;
  readonly multiAccounts: readonly MultiAccount[];
}

/** 聚合并管理 App 外壳的路由、面包屑、折叠、弹框与漫游导览状态。 */
export function useAppShellState({ account, multiAccounts }: UseAppShellStateInput) {
  const [section, setSection] = useState<string>(() => readStartupPage());
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(readSidebarCollapsed);
  const [tourOpen, setTourOpen] = useState(false);
  const [connectionOpen, setConnectionOpen] = useState(false);
  const [singleRoleReadOpen, setSingleRoleReadOpen] = useState(false);

  useWorkbenchRequest(setSection);
  useBindingNoticeRequest(setSection);

  const hasData = Boolean(account.data);
  const scanClients = account.scan;

  const knownRoles = useMemo(
    () =>
      supplementOriginalServers(
        knownRoleIdentities([
          ...Object.values(account.snapshots),
          ...account.archive.records
            .slice()
            .reverse()
            .map((record) => record.snapshot),
        ]),
        multiAccounts.flatMap((item) => (item.role ? [item.role] : [])),
      ),
    [account.snapshots, account.archive.records, multiAccounts],
  );

  const { currentSection, breadcrumbs } = useMemo(() => {
    const active =
      allGroupedPages.find((item) => item.id === section) ??
      navigation.find((item) => item.id === section) ??
      navigation[0];
    const parent = navigation.find((item) =>
      navigationGroups[item.id]?.some((page) => page.id === section),
    );
    const trail = parent ? ['崽记', parent.name, active.name] : ['崽记', active.name];
    return { currentSection: active, breadcrumbs: trail };
  }, [section]);

  const openConnection = useCallback((): void => {
    setSingleRoleReadOpen(false);
    setConnectionOpen(true);
    void scanClients();
  }, [scanClients]);

  const rereadCurrentRole = useCallback((): void => {
    if (hasData) {
      setConnectionOpen(false);
      setSingleRoleReadOpen(true);
      return;
    }
    openConnection();
  }, [hasData, openConnection]);

  const toggleSidebar = useCallback((): void => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      writeSidebarCollapsed(next);
      return next;
    });
  }, []);

  const goToReading = useCallback(() => setSection('reading'), []);
  const goToSettings = useCallback(() => setSection('settings'), []);
  const openDesktopPet = useCallback(() => setSection('desktop-pet'), []);

  useGlobalShortcuts({
    onToggleSidebar: toggleSidebar,
    onOpenSettings: goToSettings,
    onRereadRole: rereadCurrentRole,
  });

  useEffect(() => {
    return subscribeClientIntent((intent) => {
      if (intent.type === 'navigate-page') setSection(intent.pageId);
      else if (intent.type === 'open-connection-dialog') openConnection();
      else if (intent.type === 'trigger-scoped-sync') rereadCurrentRole();
      else if (intent.type === 'start-roaming-tour') setTourOpen(true);
    });
  }, [openConnection, rereadCurrentRole]);

  return {
    section,
    setSection,
    sidebarCollapsed,
    toggleSidebar,
    tourOpen,
    setTourOpen,
    connectionOpen,
    setConnectionOpen,
    singleRoleReadOpen,
    setSingleRoleReadOpen,
    knownRoles,
    currentSection,
    breadcrumbs,
    openConnection,
    rereadCurrentRole,
    goToReading,
    openDesktopPet,
  };
}
