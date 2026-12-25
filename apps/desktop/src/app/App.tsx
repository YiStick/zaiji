/**
 * @file 客户端主窗口 2.0 应用外壳：统筹双轴外观、可折叠导航、角色顶栏、快捷键与漫游引导。
 */
import { lazy, Suspense, useCallback, useEffect, useRef } from 'react';
import { ensureDialogOriginTracker, Tour } from '@zaiji/ui';
import { useAccountRead } from '../features/account-read/hooks/useAccountRead';
import type { AccountReader } from '../features/account-read/services/account-reader';
import { startStartupUpdateCheck, useAppUpdateStore } from '../features/app-updater/public';
import { useDesktopPet } from '../features/desktop-pet/hooks/useDesktopPet';
import { isPetDesktop } from '../features/desktop-pet/services/pet-bridge';
import { BindingFeedback } from '../features/multi-launch/components/BindingFeedback';
import { useMultiAccounts } from '../features/multi-launch/hooks/useMultiAccounts';
import type { ThemeId } from '../features/settings/theme-options';
import { useTheme } from '../features/settings/useTheme';
import { startOfficialNoticeSync } from '../features/workbench/services/official-notice-sync';
import { LoadBoundary } from '../shared/components/LoadBoundary';
import { useWindowResizingAttribute } from '../shared/hooks/useWindowResizingAttribute';
import { updateAppearanceState, useAppearanceStore } from '../shared/stores/appearance-store';
import { ActivePage } from './ActivePage';
import { ClosePrompt } from './components/ClosePrompt';
import { PetStartupNotice } from './components/PetStartupNotice';
import { SceneBackground } from './components/SceneBackground';
import { shouldShowTopbarRoleContext } from './navigation';
import { RetainedPages } from './RetainedPages';
import { APP_SHELL_TOUR_STEPS } from './shell-tour-steps';
import { SidebarShell } from './SidebarShell';
import { TopbarShell } from './TopbarShell';
import { useAppShellState } from './useAppShellState';
import { usePetPresetRequest } from './usePetPresetRequest';

/** 客户端检测与单角色原地重读弹框仅在用户首次打开时按需加载。 */
const AccountConnectionDialog = lazy(() =>
  import('../features/account-read/components/AccountConnectionDialog').then((module) => ({
    default: module.AccountConnectionDialog,
  })),
);
const SingleRoleReadDialog = lazy(() =>
  import('../features/account-read/components/SingleRoleReadDialog').then((module) => ({
    default: module.SingleRoleReadDialog,
  })),
);
/** 主界面只在网页预览开启桌崽时加载角色组件，原生窗口使用自己的入口。 */
const DesktopPetPreview = lazy(() =>
  import('../features/desktop-pet/DesktopPet').then(({ DesktopPet }) => ({ default: DesktopPet })),
);

/** 正式客户端和网页联调共用同一个应用外壳。 */
interface AppProps {
  /** 网页联调可传入独立模拟读取来源。 */
  readonly accountReader?: AccountReader;
}

/** 渲染 2.0 客户端外壳并维护读取流程、快捷键与漫游导览。 */
export function App({ accountReader }: AppProps) {
  useEffect(startOfficialNoticeSync, []);
  useEffect(startStartupUpdateCheck, []);
  useEffect(ensureDialogOriginTracker, []);
  useWindowResizingAttribute();
  const updateState = useAppUpdateStore();
  const hasUpdate = updateState.checkResult?.status === 'available';
  const latestVersion = hasUpdate ? (updateState.checkResult?.latestVersion ?? null) : null;

  const { theme, selectTheme } = useTheme();
  useAppearanceStore();
  const handleSelectTheme = useCallback(
    (next: ThemeId): void => {
      selectTheme(next);
      updateAppearanceState({ recipeId: next });
    },
    [selectTheme],
  );

  const account = useAccountRead(accountReader);
  const multiAccounts = useMultiAccounts();
  const pet = useDesktopPet();
  usePetPresetRequest(multiAccounts.accounts, pet.enabled);

  const shell = useAppShellState({ account, multiAccounts: multiAccounts.accounts });
  const mainRef = useRef<HTMLElement>(null);
  const closeConnection = useCallback(() => shell.setConnectionOpen(false), [shell]);
  const closeSingleRoleRead = useCallback(() => shell.setSingleRoleReadOpen(false), [shell]);
  const startShellTour = useCallback(() => shell.setTourOpen(true), [shell]);
  const closeShellTour = useCallback(() => shell.setTourOpen(false), [shell]);

  useEffect(() => {
    mainRef.current?.scrollTo?.({ top: 0 });
  }, [shell.section]);

  return (
    <div
      className="app-shell"
      data-theme={theme}
      data-sidebar-collapsed={shell.sidebarCollapsed ? 'true' : 'false'}
    >
      <SidebarShell
        section={shell.section}
        setSection={shell.setSection}
        collapsed={shell.sidebarCollapsed}
        onStartTour={startShellTour}
        hasUpdate={hasUpdate}
        updateVersion={latestVersion}
      />
      <div className="main-area">
        <SceneBackground />
        <TopbarShell
          breadcrumbs={shell.breadcrumbs}
          sidebarCollapsed={shell.sidebarCollapsed}
          onToggleSidebar={shell.toggleSidebar}
          showRoleContext={shouldShowTopbarRoleContext(shell.section)}
          account={account}
          onReading={shell.goToReading}
          onRereadCurrentRole={shell.rereadCurrentRole}
        />
        <main ref={mainRef} id="z-shell-main">
          <PetStartupNotice onOpenDesktopPet={shell.openDesktopPet} />
          <ActivePage
            section={shell.section}
            page={shell.currentSection}
            account={account}
            knownRoles={shell.knownRoles}
            multiAccounts={multiAccounts.accounts}
            pet={pet}
            theme={theme}
            onTheme={handleSelectTheme}
            onSection={shell.setSection}
            onDetectClients={shell.openConnection}
            onRereadCurrentRole={shell.rereadCurrentRole}
          />
          <RetainedPages
            section={shell.section}
            account={account}
            knownRoles={shell.knownRoles}
            multiAccounts={multiAccounts}
            onReading={shell.goToReading}
          />
        </main>
      </div>
      {pet.enabled && !isPetDesktop() && (
        <LoadBoundary>
          <Suspense fallback={null}>
            <DesktopPetPreview preview />
          </Suspense>
        </LoadBoundary>
      )}
      <BindingFeedback accounts={multiAccounts.accounts} ready={multiAccounts.loaded} />
      {shell.connectionOpen && (
        <LoadBoundary>
          <Suspense fallback={null}>
            <AccountConnectionDialog account={account} onClose={closeConnection} />
          </Suspense>
        </LoadBoundary>
      )}
      {shell.singleRoleReadOpen && (
        <LoadBoundary>
          <Suspense fallback={null}>
            <SingleRoleReadDialog
              account={account}
              managedBindings={multiAccounts.accounts}
              onClose={closeSingleRoleRead}
            />
          </Suspense>
        </LoadBoundary>
      )}
      <Tour open={shell.tourOpen} steps={APP_SHELL_TOUR_STEPS} onClose={closeShellTour} />
      <ClosePrompt />
    </div>
  );
}
