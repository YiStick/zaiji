/** @file 式神推荐页面入口，聚合阵容使用率、养成梯队、技能门槛与可选账号练度对比。 */
import { EmptyState, ListPagination } from '@zaiji/ui';
import { PageFrame } from '../../shared/components/PageFrame';
import { pageDefinitions } from '../../shared/page-definitions';
import type { AccountSnapshot } from '../../shared/types/account-types';
import { ShikigamiDetailDialog } from './components/ShikigamiDetailDialog';
import { ShikigamiFilterBar } from './components/ShikigamiFilterBar';
import { ShikigamiOverviewPanel } from './components/ShikigamiOverviewPanel';
import { ShikigamiRecommendationCard } from './components/ShikigamiRecommendationCard';
import { CARD_PAGE_SIZES, useShikigamiRecommendations } from './hooks/useShikigamiRecommendations';
import './styles/shikigami-overview.css';
import './styles/shikigami-filters.css';
import './styles/shikigami-cards.css';
import './styles/shikigami-badges.css';
import './styles/shikigami-detail.css';
import './styles/shikigami-recommendations-20.css';

/** 页面仅消费当前快照与可选跨页导航回调，角色切换与读取更新复用应用顶栏。 */
interface ShikigamiRecommendationsPageProps {
  /** 当前选中的角色账号快照；未读取时为 null，页面保持全量可浏览。 */
  readonly snapshot: AccountSnapshot | null;
  /** 可选的应用内跳转回调，支持从详情弹框前往阵容推荐页。 */
  readonly onOpenSection?: (section: string) => void;
}

/**
 * 渲染养成规划下的「式神推荐」子页面。
 * @param props 账号快照与可选页面跳转回调。
 * @returns 支持筛选、分页与阵容详情查看的标准页面。
 */
export function ShikigamiRecommendationsPage({
  snapshot,
  onOpenSection,
}: ShikigamiRecommendationsPageProps) {
  /** 业务派生、分页与详情选择由专用 Hook 统一管理。 */
  const {
    filters,
    overview,
    filtered,
    visible,
    currentPage,
    cardSize,
    selectedItem,
    changeFilters,
    resetFilters,
    setPage,
    changeCardSize,
    openDetail,
    closeDetail,
  } = useShikigamiRecommendations(snapshot);

  /** openLineupRecommendations 提供给详情弹框以直达阵容推荐页。 */
  const openLineupRecommendations = onOpenSection
    ? () => onOpenSection('lineup-recommendations')
    : undefined;

  return (
    <PageFrame
      page={pageDefinitions['shikigami-recommendations']}
      className="shikigami-recommendations-page"
      skeleton="catalog"
      headerVariant="integrated"
    >
      <ShikigamiOverviewPanel overview={overview} />

      <ShikigamiFilterBar
        filters={filters}
        overview={overview}
        resultCount={filtered.length}
        onChange={changeFilters}
        onReset={resetFilters}
      />

      {filtered.length > 0 ? (
        <section className="shikigami-rec-grid" aria-label="推荐式神列表">
          {visible.map((item) => (
            <ShikigamiRecommendationCard key={item.heroId} item={item} onOpenDetail={openDetail} />
          ))}
        </section>
      ) : (
        <EmptyState
          icon="search"
          title="暂无匹配的推荐式神"
          description="当前筛选条件未命中式神，请尝试切换梯队、副本场景或清空搜索关键词。"
          actionLabel="清空全部筛选"
          onAction={resetFilters}
        />
      )}

      <ListPagination
        total={filtered.length}
        page={currentPage + 1}
        pageSize={cardSize}
        onPageChange={(nextPage) => setPage(nextPage - 1)}
        pageSizeOptions={CARD_PAGE_SIZES}
        onPageSizeChange={(nextSize) => {
          const matched = CARD_PAGE_SIZES.find((value) => value === nextSize);
          if (matched != null) changeCardSize(matched);
        }}
        hideOnSinglePage
      />

      {selectedItem && (
        <ShikigamiDetailDialog
          item={selectedItem}
          onClose={closeDetail}
          onOpenLineupRecommendations={openLineupRecommendations}
        />
      )}
    </PageFrame>
  );
}
