/** @file 使用明确分支选择当前页面，独立页面具备加载和错误边界，不管理后台页挂载。 */
import { lazy, Suspense, useCallback, type ReactNode } from 'react';
import type { PageSkeletonKind } from '@zaiji/ui';
import type { AccountReadState } from '../features/account-read/overview';
import type { useDesktopPet } from '../features/desktop-pet/hooks/useDesktopPet';
import type { useMultiAccounts } from '../features/multi-launch/hooks/useMultiAccounts';
import type { ThemeId } from '../features/settings/theme-options';
import { LazyPageFallback } from '../shared/components/LazyPageFallback';
import { LoadBoundary } from '../shared/components/LoadBoundary';
import type { RoleIdentity } from '../shared/identity/role-identity';
import { AnalysisPages } from './AnalysisPages';
import { GroupHubPage } from './GroupHubPage';
import { GrowthPages } from './GrowthPages';
import { ReferencePages } from './ReferencePages';
import { gameAssetsPage, navigationGroups, soulCalculatorPage } from './navigation';
import type { NavigationItem } from './navigation';

function renderLazyPage(
  key: string | undefined,
  label: string,
  children: ReactNode,
  skeleton: PageSkeletonKind = 'catalog',
): ReactNode {
  return (
    <LoadBoundary key={key}>
      <Suspense fallback={<LazyPageFallback label={label} skeleton={skeleton} />}>
        {children}
      </Suspense>
    </LoadBoundary>
  );
}

const ReadingPage = lazy(() =>
  import('./ReadingPage').then((module) => ({ default: module.ReadingPage })),
);
const DesktopPetPage = lazy(() =>
  import('../features/desktop-pet/DesktopPetPage').then((module) => ({
    default: module.DesktopPetPage,
  })),
);
const SettingsPage = lazy(() =>
  import('./SettingsPage').then((module) => ({ default: module.SettingsPage })),
);
const HelpPage = lazy(() => import('./HelpPage').then((module) => ({ default: module.HelpPage })));
const WorkbenchPage = lazy(() =>
  import('../features/workbench/WorkbenchPage').then((module) => ({
    default: module.WorkbenchPage,
  })),
);
const LineupConfigurationsPage = lazy(() =>
  import('../features/lineup-configurations/LineupConfigurationsPage').then((module) => ({
    default: module.LineupConfigurationsPage,
  })),
);

interface ActivePageProps {
  readonly section: string;
  readonly page: NavigationItem;
  readonly account: AccountReadState;
  readonly knownRoles: RoleIdentity[];
  readonly multiAccounts: ReturnType<typeof useMultiAccounts>['accounts'];
  readonly pet: ReturnType<typeof useDesktopPet>;
  readonly theme: ThemeId;
  readonly onTheme: (theme: ThemeId) => void;
  readonly onSection: (section: string) => void;
  readonly onDetectClients: () => void;
  readonly onRereadCurrentRole?: () => void;
}

/** 选择前台页面（覆盖全部 23 个页面与 4 个一级分组总览）。 */
export function ActivePage({
  section,
  page,
  account,
  knownRoles,
  multiAccounts,
  pet,
  theme,
  onTheme,
  onSection,
  onDetectClients,
  onRereadCurrentRole,
}: ActivePageProps) {
  const goToReading = useCallback(() => onSection('reading'), [onSection]);
  const goToWindows = useCallback(() => onSection('windows'), [onSection]);
  const openAssets = useCallback(() => onSection(gameAssetsPage.id), [onSection]);

  if (section === soulCalculatorPage.id || section === 'windows') return null;
  if (section === 'workbench') {
    return renderLazyPage(
      undefined,
      '工作台',
      <WorkbenchPage
        snapshot={account.data}
        accounts={multiAccounts}
        onReading={goToReading}
        onOpenWindows={goToWindows}
      />,
      'dashboard',
    );
  }
  if (section === 'reading') {
    return renderLazyPage(
      section,
      '数据档案',
      <ReadingPage
        account={account}
        knownRoles={knownRoles}
        openAssets={openAssets}
        onDetectClients={onDetectClients}
      />,
      'utility',
    );
  }
  if (
    section === 'game-assets' ||
    section === 'team-presets' ||
    section === 'soul-discard' ||
    section === 'soul-analysis'
  ) {
    return (
      <AnalysisPages
        section={section}
        account={account}
        goToReading={goToReading}
        onOpenSection={onSection}
        onRereadCurrentRole={onRereadCurrentRole}
      />
    );
  }
  if (section === 'realm-card-synthesis' || section === 'shikigami-recommendations') {
    return (
      <GrowthPages
        section={section}
        account={account}
        goToReading={goToReading}
        onOpenSection={onSection}
      />
    );
  }
  if (section === 'lineup-configurations') {
    return renderLazyPage(
      section,
      '阵容配置',
      <LineupConfigurationsPage snapshot={account.data} theme={theme} onOpenSection={onSection} />,
      'studio',
    );
  }
  if (
    section === 'growth-calendar' ||
    section === 'fengmo' ||
    section === 'virtual-location' ||
    section === 'lineup-recommendations' ||
    section === 'creator-recommendations'
  ) {
    return <ReferencePages section={section} onOpenSection={onSection} />;
  }
  if (section === 'desktop-pet' || section === 'settings') {
    return renderLazyPage(
      section,
      page.title,
      section === 'desktop-pet' ? (
        <DesktopPetPage pet={pet} />
      ) : (
        <SettingsPage
          theme={theme}
          onTheme={onTheme}
          archive={account.archive}
          busy={account.busy}
        />
      ),
      section === 'desktop-pet' ? 'catalog' : 'utility',
    );
  }
  if (section === 'help') {
    return renderLazyPage(section, page.title, <HelpPage onOpenSection={onSection} />, 'utility');
  }
  if (Object.hasOwn(navigationGroups, section)) {
    return <GroupHubPage page={page} onOpenSection={onSection} />;
  }
  return <GroupHubPage page={page} onOpenSection={onSection} />;
}
