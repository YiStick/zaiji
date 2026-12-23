/** @file 按访问时机加载数据分析下的真实页面，共用账号状态并保留加载和失败边界。 */
import { lazy, Suspense } from 'react';
import type { AccountReadState } from '../features/account-read/overview';
import { LazyPageFallback } from '../shared/components/LazyPageFallback';
import { LoadBoundary } from '../shared/components/LoadBoundary';
import { pageDefinitions } from '../shared/page-definitions';

/** 两个数据页面仅在首次访问时加载，避免把资产资料带入首屏。 */
const GameAssetsPage = lazy(() =>
  import('../features/account-read/GameAssetsPage').then((module) => ({
    default: module.GameAssetsPage,
  })),
);
const PlayerPlansPage = lazy(() =>
  import('../features/team-presets/PlayerPlansPage').then((module) => ({
    default: module.PlayerPlansPage,
  })),
);
/** 弃置工具独立加载，不把博主资料与满级评分带入资产首屏。 */
const SoulDiscardPage = lazy(() =>
  import('../features/soul-discard/SoulDiscardPage').then((module) => ({
    default: module.SoulDiscardPage,
  })),
);
/** 御魂分析独立加载，按需载入一速、PVE 批量计算与雷达视图。 */
const SoulAnalysisPage = lazy(() =>
  import('../features/soul-analysis/SoulAnalysisPage').then((module) => ({
    default: module.SoulAnalysisPage,
  })),
);

/** 数据页面组合所需的最小契约。 */
interface AnalysisPagesProps {
  /** 数据分析中按需加载的页面编号。 */
  readonly section: 'game-assets' | 'team-presets' | 'soul-discard' | 'soul-analysis';
  /** 应用统一持有的读取状态和前往读取页/切换页面的动作。 */
  readonly account: AccountReadState;
  readonly goToReading: () => void;
  readonly onOpenSection: (section: string) => void;
  /** 可选的原地重新读取当前角色回调，保留未读取时的跳转回退。 */
  readonly onRereadCurrentRole?: () => void;
}

/** 加载当前数据页面。@param props 页面编号和共享账号状态。@returns 有错误边界的按需页面。 */
export function AnalysisPages({
  section,
  account,
  goToReading,
  onOpenSection,
  onRereadCurrentRole,
}: AnalysisPagesProps) {
  let content = <GameAssetsPage account={account} goToReading={goToReading} />;
  if (section === 'soul-discard') {
    content = (
      <SoulDiscardPage
        account={account}
        goToReading={goToReading}
        onRereadCurrentRole={onRereadCurrentRole}
      />
    );
  } else if (section === 'soul-analysis') {
    content = (
      <SoulAnalysisPage account={account} goToReading={goToReading} onOpenSection={onOpenSection} />
    );
  } else if (section === 'team-presets') {
    content = <PlayerPlansPage account={account} goToReading={goToReading} />;
  }
  const skeleton = section === 'soul-analysis' ? 'dashboard' : 'catalog';
  return (
    <LoadBoundary key={section}>
      <Suspense
        fallback={<LazyPageFallback label={pageDefinitions[section].title} skeleton={skeleton} />}
      >
        {content}
      </Suspense>
    </LoadBoundary>
  );
}
