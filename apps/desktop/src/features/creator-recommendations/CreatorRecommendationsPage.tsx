/** @file 博主推荐主页面（版本 A：精选名片卡片流），组合筛选台、名片网格、详情弹框与复制反馈。 */
import { useState } from 'react';
import { Button, EmptyState, IconButton } from '@zaiji/ui';
import { PageFrame } from '../../shared/components/PageFrame';
import { pageDefinitions } from '../../shared/page-definitions';
import { CreatorCard } from './components/CreatorCard';
import { CreatorDetailDialog } from './components/CreatorDetailDialog';
import { CreatorFiltersBar } from './components/CreatorFiltersBar';
import { CreatorQuickDirectoryDrawer } from './components/CreatorQuickDirectoryDrawer';
import { useCreatorRecommendations } from './hooks/useCreatorRecommendations';
import './styles/creator-recommendations.css';
import './styles/creator-filters.css';
import './styles/creator-card.css';
import './styles/creator-platforms.css';
import './styles/creator-detail.css';
import './styles/creator-recommendations-20.css';

/** 博主推荐页面的外部路由回调参数。 */
interface CreatorRecommendationsPageProps {
  /** 点击仓库联动角标时，请求主应用切换至御魂整理或阵容推荐页面。 */
  readonly onOpenSection?: (section: string) => void;
}

/**
 * 渲染「阵容管理 → 博主推荐」完整功能页。
 * @param props 可选的应用内页面跳转回调。
 * @returns 包含 KPI 概览、多维筛选台、3 列名片流与详情弹框的标准页面。
 */
export function CreatorRecommendationsPage({ onOpenSection }: CreatorRecommendationsPageProps) {
  /** state 集中维护筛选条件、收藏持久化、详情选中项与剪贴板提示。 */
  const state = useCreatorRecommendations();
  const [directoryOpen, setDirectoryOpen] = useState(false);

  return (
    <PageFrame
      page={pageDefinitions['creator-recommendations']}
      className="creator-recommendations-page cr-root"
      skeleton="catalog"
      headerVariant="integrated"
      actions={
        <div className="cr-top-actions">
          <Button size="sm" variant="secondary" onClick={() => setDirectoryOpen(true)}>
            全平台名录
          </Button>
          <div className="cr-kpi-strip" aria-label="博主收录统计">
            <div className="cr-kpi-card">
              <span className="cr-kpi-label">活跃博主</span>
              <strong className="cr-kpi-value">{state.totalCreators}</strong>
            </div>
            <div className="cr-kpi-card">
              <span className="cr-kpi-label">已核实直链</span>
              <strong className="cr-kpi-value cr-kpi-value--success">
                {state.totalVerifiedLinks}
              </strong>
            </div>
            <div className="cr-kpi-card">
              <span className="cr-kpi-label">我的收藏</span>
              <strong className="cr-kpi-value cr-kpi-value--accent">
                {state.favoriteIds.size}
              </strong>
            </div>
          </div>
        </div>
      }
    >
      <div className="cr-panel cr-legend-bar" aria-label="平台图标说明">
        <span className="cr-legend-item">
          <span className="cr-legend-dot cr-legend-dot--verified" aria-hidden="true" />
          <strong>实线平台图标</strong>：点击在浏览器直达已核实主页
        </span>
        <span className="cr-legend-item">
          <span className="cr-legend-dot cr-legend-dot--nickname" aria-hidden="true" />
          <strong>虚线平台图标</strong>：点击在浏览器打开站内搜索（详情弹框可复制昵称）
        </span>
      </div>

      <CreatorFiltersBar
        filters={state.filters}
        categoryCounts={state.categoryCounts}
        platformCounts={state.platformCounts}
        favoriteCount={state.favoriteIds.size}
        hasActiveFilters={state.hasActiveFilters}
        onCategoryChange={state.setCategory}
        onPrimaryOnlyChange={state.setPrimaryOnly}
        onPlatformChange={state.setPlatform}
        onSceneToggle={state.toggleScene}
        onQueryChange={state.setQuery}
        onFavoritesOnlyToggle={state.toggleFavoritesOnly}
        onSortChange={state.setSort}
        onReset={state.resetFilters}
      />

      <div className="cr-panel cr-status-bar" aria-live="polite">
        <span className="cr-status-text">
          当前显示 <strong>{state.filteredCreators.length}</strong> / {state.totalCreators} 位博主
        </span>
        <span className="cr-status-hint">
          跨赛道博主已去重合并并标注「主攻 + 兼顾」，外链均在新窗口打开
        </span>
      </div>

      {state.filteredCreators.length > 0 ? (
        <div className="cr-grid" aria-label="精选博主名片列表">
          {state.filteredCreators.map((creator) => (
            <CreatorCard
              key={creator.id}
              creator={creator}
              isFavorite={state.favoriteIds.has(creator.id)}
              onToggleFavorite={state.toggleFavorite}
              onOpenDetail={state.openCreator}
              onOpenSection={onOpenSection}
            />
          ))}
        </div>
      ) : (
        <EmptyState
          icon="search"
          title="没有匹配的博主"
          description="当前组合条件（赛道 / 平台 / 热词 / 搜索 / 收藏）下暂无结果，可放宽条件或一键重置。"
          actionLabel="重置全部筛选"
          onAction={state.resetFilters}
        />
      )}

      {state.activeCreator && (
        <CreatorDetailDialog
          creator={state.activeCreator}
          isFavorite={state.favoriteIds.has(state.activeCreator.id)}
          onClose={state.closeCreator}
          onToggleFavorite={state.toggleFavorite}
          onCopy={state.copyText}
          onOpenSection={onOpenSection}
        />
      )}

      {state.toast && (
        <div className="cr-toast" role="status" aria-live="polite">
          <span>{state.toast}</span>
          <IconButton
            label="关闭提示"
            icon="close"
            size="xs"
            className="cr-toast-close"
            onClick={state.dismissToast}
          />
        </div>
      )}

      <CreatorQuickDirectoryDrawer
        open={directoryOpen}
        onClose={() => setDirectoryOpen(false)}
        creators={state.filteredCreators}
      />
    </PageFrame>
  );
}
