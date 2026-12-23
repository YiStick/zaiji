/** @file 按需加载养成规划下的动态页面，透传当前选中角色快照并保留错误与加载边界。 */
import { lazy, Suspense } from 'react';
import type { AccountReadState } from '../features/account-read/overview';
import { LazyPageFallback } from '../shared/components/LazyPageFallback';
import { LoadBoundary } from '../shared/components/LoadBoundary';
import { pageDefinitions } from '../shared/page-definitions';

/** 结界卡计划首次打开时才载入卡片目录和计算规则。 */
const RealmCardSynthesisPage = lazy(() =>
  import('../features/realm-card-synthesis/RealmCardSynthesisPage').then((module) => ({
    default: module.RealmCardSynthesisPage,
  })),
);

/** 式神推荐页按需加载，不把阵容推荐目录与式神图鉴带入应用首屏。 */
const ShikigamiRecommendationsPage = lazy(() =>
  import('../features/shikigami-recommendations/ShikigamiRecommendationsPage').then((module) => ({
    default: module.ShikigamiRecommendationsPage,
  })),
);

/** 养成规划按需页面所需的最小上下文。 */
interface GrowthPagesProps {
  /** 养成规划中依赖可选账号快照的页面编号。 */
  readonly section: 'realm-card-synthesis' | 'shikigami-recommendations';
  /** 应用持有的账号状态，提供当前选中角色快照。 */
  readonly account: AccountReadState;
  /** 前往数据档案页的回调。 */
  readonly goToReading: () => void;
  /** 应用内切换页面的回调。 */
  readonly onOpenSection: (section: string) => void;
}

/**
 * 加载当前养成规划页面。
 * @param props 页面编号、账号状态与导航回调。
 * @returns 具备加载占位与错误边界的页面节点。
 */
export function GrowthPages({ section, account, goToReading, onOpenSection }: GrowthPagesProps) {
  /** latestSnapshot 供结界卡合成使用最新库存，式神推荐复用 account.data 以兼容历史快照对比。 */
  const latestSnapshot =
    account.activePid == null ? null : (account.snapshots[account.activePid] ?? null);

  const skeleton = section === 'realm-card-synthesis' ? 'studio' : 'catalog';

  return (
    <LoadBoundary key={section}>
      <Suspense
        fallback={<LazyPageFallback label={pageDefinitions[section].title} skeleton={skeleton} />}
      >
        {section === 'realm-card-synthesis' ? (
          <RealmCardSynthesisPage
            snapshot={latestSnapshot}
            isLoading={!account.archive.loaded}
            onReading={goToReading}
          />
        ) : (
          <ShikigamiRecommendationsPage snapshot={account.data} onOpenSection={onOpenSection} />
        )}
      </Suspense>
    </LoadBoundary>
  );
}
