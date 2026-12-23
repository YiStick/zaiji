/** @file 式神推荐筛选与排序面板，支持梯队、副本场景、稀有度、账号状态与关键词组合查询。 */
import { Button, ChoiceMenu, FilterChip, Input, SectionHeader } from '@zaiji/ui';
import {
  SHIKIGAMI_CATEGORY_OPTIONS,
  SHIKIGAMI_OWNERSHIP_OPTIONS,
  SHIKIGAMI_RARITY_OPTIONS,
  SHIKIGAMI_SORT_OPTIONS,
  SHIKIGAMI_TIER_META,
  SHIKIGAMI_TIER_ORDER,
} from '../model/recommendation-types';
import type {
  OwnershipFilter,
  ShikigamiRarityFilter,
  ShikigamiRecommendationFilters,
  ShikigamiRecommendationOverview,
  ShikigamiSortKey,
  ShikigamiTier,
} from '../model/recommendation-types';

/** 筛选栏由页面或 Hook 统一持有条件状态，只提交完整的新筛选对象。 */
interface ShikigamiFilterBarProps {
  /** 当前生效的筛选与排序条件。 */
  readonly filters: ShikigamiRecommendationFilters;
  /** 用于显示各梯队数量及判断是否已关联账号。 */
  readonly overview: ShikigamiRecommendationOverview;
  /** 当前筛选条件命中的式神数量。 */
  readonly resultCount: number;
  /** 更新筛选或排序条件并重置分页。 */
  readonly onChange: (next: ShikigamiRecommendationFilters) => void;
  /** 一键恢复默认筛选与排序。 */
  readonly onReset: () => void;
}

/**
 * 渲染梯队与场景快捷筛选按钮以及下拉搜索条。
 * @param props 当前筛选条件、总览数量与更新回调。
 * @returns 式神推荐检索与排序面板。
 */
export function ShikigamiFilterBar({
  filters,
  overview,
  resultCount,
  onChange,
  onReset,
}: ShikigamiFilterBarProps) {
  /** activeTierHint 在选中具体梯队时给出对应梯队的养成说明。 */
  const activeTierHint =
    filters.tier === 'all'
      ? '技能门槛按「最低可用 → 推荐满配」展示，点击式神卡片可查看全部适配阵容与阵容码。'
      : `${SHIKIGAMI_TIER_META[filters.tier].label}：${SHIKIGAMI_TIER_META[filters.tier].description}`;

  /**
   * 切换梯队筛选条件。
   * @param tier 目标梯队或全部。
   * @returns 无返回值。
   */
  function handleTierChange(tier: ShikigamiTier | 'all'): void {
    onChange({ ...filters, tier });
  }

  return (
    <section className="shikigami-rec-browser" aria-label="式神推荐筛选与排序">
      <SectionHeader title="筛选与排序" />

      <div className="shikigami-rec-chip-group" role="group" aria-label="养成优先级梯队">
        <FilterChip
          active={filters.tier === 'all'}
          count={overview.totalShikigamiCount}
          onToggle={() => handleTierChange('all')}
        >
          全部梯队
        </FilterChip>
        {SHIKIGAMI_TIER_ORDER.map((tier) => {
          /** meta 提供梯队中文名和提示说明。 */
          const meta = SHIKIGAMI_TIER_META[tier];
          return (
            <FilterChip
              key={tier}
              active={filters.tier === tier}
              count={overview.tierCounts[tier]}
              onToggle={() => handleTierChange(tier)}
            >
              {meta.label}
            </FilterChip>
          );
        })}
      </div>

      <div className="shikigami-rec-chip-group" role="group" aria-label="覆盖副本场景">
        {SHIKIGAMI_CATEGORY_OPTIONS.map((option) => (
          <FilterChip
            key={option.value}
            active={filters.category === option.value}
            onToggle={() => onChange({ ...filters, category: option.value })}
          >
            {option.label}
          </FilterChip>
        ))}
      </div>

      <div className="shikigami-rec-filters">
        <label className="shikigami-rec-search">
          搜索式神、定位或阵容
          <Input
            type="search"
            controlSize="sm"
            value={filters.query}
            placeholder="输入式神名、技能门槛、定位或阵容名"
            onChange={(event) => onChange({ ...filters, query: event.target.value })}
          />
        </label>

        <div className="shikigami-rec-field">
          <span>稀有度</span>
          <ChoiceMenu<ShikigamiRarityFilter>
            size="sm"
            ariaLabel="按稀有度筛选"
            value={filters.rarity}
            options={SHIKIGAMI_RARITY_OPTIONS}
            onChange={(rarity) => onChange({ ...filters, rarity })}
          />
        </div>

        <div
          className="shikigami-rec-field"
          title={overview.accountLinked ? undefined : '读取账号后可按持有与练度状态筛选'}
        >
          <span>账号练度状态</span>
          <ChoiceMenu<OwnershipFilter>
            size="sm"
            ariaLabel="按账号练度筛选"
            value={overview.accountLinked ? filters.ownership : 'all'}
            disabled={!overview.accountLinked}
            options={SHIKIGAMI_OWNERSHIP_OPTIONS}
            onChange={(ownership) => onChange({ ...filters, ownership })}
          />
        </div>

        <div className="shikigami-rec-field">
          <span>排序方式</span>
          <ChoiceMenu<ShikigamiSortKey>
            size="sm"
            ariaLabel="排序方式"
            value={filters.sortBy}
            options={SHIKIGAMI_SORT_OPTIONS}
            onChange={(sortBy) => onChange({ ...filters, sortBy })}
          />
        </div>

        <Button size="sm" variant="secondary" onClick={onReset}>
          清空筛选
        </Button>
      </div>

      <div className="shikigami-rec-result-meta">
        <span role="status">
          共匹配 {resultCount} / {overview.totalShikigamiCount} 位式神
        </span>
        <span>{activeTierHint}</span>
      </div>
    </section>
  );
}
