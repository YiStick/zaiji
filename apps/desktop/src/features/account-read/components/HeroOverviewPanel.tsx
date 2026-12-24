/** @file 游戏资产式神页签总览面板：整合顶部统计、已分解/未收录预警、搜索筛选与上线倒序卡片分组。 */
import { useMemo } from 'react';
import { GAME_RARITY_STYLES, RarityBadge, ShikigamiRosterCard } from '@zaiji/game-assets';
import { EmptyState, FilterChip, FilterToolbar, Input, NoticeBanner } from '@zaiji/ui';
import type { AccountSnapshot, DataRow } from '../../../shared/types/account-types';
import { buildHeroOverview } from '../model/hero-overview';
import { filterHeroSections } from '../model/hero-overview-helpers';
import {
  HERO_CATEGORY_META,
  TOP_RARITY_CATEGORIES,
  type HeroOverviewCategory,
} from '../model/hero-overview-types';
import { HeroOverviewAlerts } from './HeroOverviewAlerts';
import { HeroOverviewStats } from './HeroOverviewStats';

/** 允许从共享筛选值还原的顶部稀有度集合。 */
const FILTERABLE_CATEGORIES: ReadonlySet<string> = new Set(TOP_RARITY_CATEGORIES);

/** HeroOverviewPanel 组件输入契约。 */
export interface HeroOverviewPanelProps {
  /** 当前账号快照。 */
  readonly data: AccountSnapshot;
  /** 汇总后的式神展示行（未读取时为空）。 */
  readonly heroRows: readonly DataRow[] | null | undefined;
  /** 当前搜索关键字。 */
  readonly query: string;
  /** 更新搜索关键字。 */
  readonly onQueryChange: (value: string) => void;
  /** 当前稀有度筛选值（「全部」表示未选中）。 */
  readonly category: string;
  /** 更新稀有度筛选值。 */
  readonly onCategoryChange: (value: string) => void;
}

/**
 * 渲染新版式神总览页签：顶部图鉴与达摩统计、分解/未收录预警、搜索条与上线倒序分组卡片。
 * @param props 账号快照、汇总式神列表、搜索与分类筛选状态。
 * @returns 式神总览面板。
 */
export function HeroOverviewPanel({
  data,
  heroRows,
  query,
  onQueryChange,
  category,
  onCategoryChange,
}: HeroOverviewPanelProps) {
  const overview = useMemo(() => buildHeroOverview(data, heroRows), [data, heroRows]);
  const activeCategory: HeroOverviewCategory | null = FILTERABLE_CATEGORIES.has(category)
    ? (category as HeroOverviewCategory)
    : null;
  const safeQuery = query ?? '';
  const visibleSections = useMemo(
    () => filterHeroSections(overview.sections, activeCategory, safeQuery),
    [overview.sections, activeCategory, safeQuery],
  );
  const hasActiveFilters = Boolean(safeQuery.trim()) || activeCategory !== null;

  /** 点击顶部稀有度统计卡时切换筛选，再次点击恢复全部。 */
  function handleToggleCategory(next: HeroOverviewCategory): void {
    onCategoryChange(activeCategory === next ? '全部' : next);
  }

  /** 一键清空搜索词与分类筛选。 */
  function handleReset(): void {
    onQueryChange('');
    onCategoryChange('全部');
  }

  return (
    <div className="hero-overview-panel" role="region" aria-label="式神总览">
      {data.errors?.heroes && (
        <NoticeBanner tone="danger">读取失败：{data.errors.heroes}</NoticeBanner>
      )}

      <HeroOverviewStats
        collectionState={overview.collectionState}
        rarityStats={overview.rarityStats}
        darumaStats={overview.darumaStats}
        activeCategory={activeCategory}
        onToggleCategory={handleToggleCategory}
      />

      <HeroOverviewAlerts
        collectionState={overview.collectionState}
        collectionError={data.errors?.collected_hero_ids}
        decomposed={overview.decomposed}
        uncollected={overview.uncollected}
      />

      <FilterToolbar
        className="dataset-tools hero-overview-toolbar"
        hasActiveFilters={hasActiveFilters}
        onReset={handleReset}
        trailing={
          <p className="dataset-desc">
            按正式上线顺序倒序展示当前持有式神；点击顶部稀有度可筛选分组。
          </p>
        }
        filters={
          <div className="filters">
            <Input
              controlSize="sm"
              value={safeQuery}
              onChange={(event) => onQueryChange(event.target.value)}
              aria-label="筛选数据"
              placeholder="搜索式神名称或编号"
            />
            {activeCategory && (
              <FilterChip
                active
                onToggle={() => onCategoryChange('全部')}
                onRemove={() => onCategoryChange('全部')}
              >
                分类：{HERO_CATEGORY_META[activeCategory].label}
              </FilterChip>
            )}
          </div>
        }
      />

      {overview.heroesState === 'unread' ? (
        <EmptyState
          icon="folder"
          title="尚未读取式神列表"
          description="重新读取角色后，这里将按稀有度分组展示当前持有的全部式神。"
        />
      ) : overview.heroesState === 'failed' ? (
        <EmptyState
          icon="folder"
          title="式神列表读取失败"
          description="请先根据上方错误提示排查后重新读取角色。"
        />
      ) : visibleSections.length === 0 ? (
        <EmptyState
          icon={hasActiveFilters ? 'search' : 'folder'}
          title={hasActiveFilters ? '没有匹配的式神' : '当前未持有式神'}
          description={
            hasActiveFilters
              ? '试试更换搜索关键词，或清空当前稀有度筛选。'
              : '本次读取到的账号式神列表为空。'
          }
          actionLabel={hasActiveFilters ? '清空筛选' : undefined}
          onAction={hasActiveFilters ? handleReset : undefined}
        />
      ) : (
        <div className="hero-group-list">
          {visibleSections.map((section) => (
            <section key={section.category} className="hero-group-card" aria-label={section.title}>
              <header className="hero-group-header">
                <h3 className="hero-group-title">
                  {Object.hasOwn(GAME_RARITY_STYLES, section.category) ? (
                    <>
                      <RarityBadge rarity={section.category} size="md" />
                      <span>式神</span>
                    </>
                  ) : (
                    section.title
                  )}
                </h3>
                <span className="hero-group-meta z-num">
                  {section.ownedKinds}/{section.totalKinds} 种 · {section.ownedCopies} 只
                  {section.missingKinds > 0 ? ` · 缺 ${section.missingKinds} 种` : ''}
                </span>
              </header>
              <div className="hero-group-grid">
                {section.items.map((item) => (
                  <ShikigamiRosterCard
                    key={item.heroId}
                    heroId={item.heroId}
                    name={item.name}
                    count={item.count}
                    avatarSrc={item.avatar}
                    skillLevels={item.skillLevels}
                    skillsMaxed={item.skillsMaxed}
                    skillText={item.skillText}
                  />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
