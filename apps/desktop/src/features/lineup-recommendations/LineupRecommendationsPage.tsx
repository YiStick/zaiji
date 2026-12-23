/** @file 阵容推荐页面，组合离线资料、筛选分页及配置详情。 */
import { useMemo, useState } from 'react';
import { EmptyState, ListPagination, ResponsiveGrid, SectionHeader } from '@zaiji/ui';
import { PageFrame } from '../../shared/components/PageFrame';
import { pageDefinitions } from '../../shared/page-definitions';
import { paginationRange } from '../../shared/pagination';
import { RecommendationCard } from './components/RecommendationCard';
import { RecommendationCategories } from './components/RecommendationCategories';
import { RecommendationDetails } from './components/RecommendationDetails';
import { RecommendationFilterBar } from './components/RecommendationFilterBar';
import { lineupRecommendations } from './model/recommendation-catalog';
import { filterRecommendations } from './model/recommendation-filter';
import type { LineupRecommendation, RecommendationFilters } from './model/recommendation-types';
import './styles/recommendations.css';
import './styles/recommendation-loadout.css';
import './styles/recommendation-details.css';
import './styles/recommendation-qr.css';
import './styles/recommendations-20.css';

/** 推荐阵容卡片每页默认显示十二项。 */
const DEFAULT_CARD_PAGE_SIZE = 12;

/** 展示推荐页。@returns 不依赖账号读取的阵容浏览页面。 */
export function LineupRecommendationsPage() {
  /** filters、page 控制列表；selected 指向详情资料。 */
  const [filters, setFilters] = useState<RecommendationFilters>({
    query: '',
    category: '',
    difficulty: 0,
  });
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<LineupRecommendation | null>(null);

  /** filtered 保留原稿顺序；current、visible 使用共享分页边界。 */
  const filtered = useMemo(() => filterRecommendations(lineupRecommendations, filters), [filters]);
  const { current } = paginationRange(filtered.length, DEFAULT_CARD_PAGE_SIZE, page);
  const visible = filtered.slice(
    current * DEFAULT_CARD_PAGE_SIZE,
    (current + 1) * DEFAULT_CARD_PAGE_SIZE,
  );

  /** 更新筛选并回首页。@param next 完整条件。@returns 无返回值。 */
  function changeFilters(next: RecommendationFilters): void {
    setFilters(next);
    setPage(0);
  }

  return (
    <PageFrame
      page={pageDefinitions['lineup-recommendations']}
      className="recommendations-page"
      skeleton="catalog"
      headerVariant="integrated"
    >
      <section className="recommendation-browser" aria-label="副本阵容浏览">
        <SectionHeader title="副本阵容" />
        <RecommendationCategories filters={filters} onChange={changeFilters} />
        <RecommendationFilterBar
          filters={filters}
          count={filtered.length}
          onChange={changeFilters}
        />
        <p className="recommendation-help">未注明的配装要求请在使用前核对。</p>
      </section>
      <ResponsiveGrid preset="cards" className="recommendation-list">
        {visible.map((entry) => (
          <RecommendationCard key={entry.id} entry={entry} onDetails={() => setSelected(entry)} />
        ))}
      </ResponsiveGrid>
      {filtered.length === 0 && (
        <EmptyState
          icon="search"
          title="没有匹配的阵容"
          description="没有匹配的阵容，试试其他关键词或清空筛选。"
          actionLabel="清空全部筛选"
          onAction={() => changeFilters({ query: '', category: '', difficulty: 0 })}
        />
      )}
      <ListPagination
        total={filtered.length}
        page={current + 1}
        pageSize={DEFAULT_CARD_PAGE_SIZE}
        onPageChange={(nextPage) => setPage(nextPage - 1)}
        hideOnSinglePage
      />
      {selected && <RecommendationDetails entry={selected} onClose={() => setSelected(null)} />}
    </PageFrame>
  );
}
