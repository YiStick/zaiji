/** @file 博主推荐的筛选与检索控制台，提供赛道、主攻开关、平台、热词、搜索、排序与收藏过滤。 */
import { memo } from 'react';
import {
  Button,
  Checkbox,
  ChoiceMenu,
  FilterChip,
  IconButton,
  Input,
  PlatformIcon,
  UiIcon,
} from '@zaiji/ui';
import {
  CREATOR_HOT_SCENES,
  CREATOR_PLATFORMS,
  CREATOR_PLATFORM_META,
} from '../model/creator-catalog';
import type {
  CreatorCategoryCounts,
  CreatorCategoryFilter,
  CreatorFilterState,
  CreatorPlatformCounts,
  CreatorPlatformFilter,
  CreatorSortMode,
} from '../model/creator-types';

/** 一级赛道按钮组的固定展示文案与标识。 */
const CATEGORY_OPTIONS: readonly { readonly id: CreatorCategoryFilter; readonly label: string }[] =
  [
    { id: 'all', label: '全部' },
    { id: 'pve', label: 'PVE 攻略博主' },
    { id: 'pvp', label: '斗技博主' },
    { id: 'guild', label: '道馆类博主' },
  ];

/** 排序下拉选项配置。 */
const SORT_OPTIONS: readonly { readonly value: CreatorSortMode; readonly label: string }[] = [
  { value: 'default', label: '默认推荐排序' },
  { value: 'verified-links', label: '已核实直链优先' },
  { value: 'favorites-first', label: '已收藏优先' },
];

/** 筛选栏组件的外部状态与变更回调。 */
interface CreatorFiltersBarProps {
  /** 当前筛选与排序条件、动态计数、收藏数及重置开关状态。 */
  readonly filters: CreatorFilterState;
  readonly categoryCounts: CreatorCategoryCounts;
  readonly platformCounts: CreatorPlatformCounts;
  readonly favoriteCount: number;
  readonly hasActiveFilters: boolean;
  /** 赛道、主攻、平台、热词、搜索、收藏、排序及重置回调。 */
  readonly onCategoryChange: (category: CreatorCategoryFilter) => void;
  readonly onPrimaryOnlyChange: (primaryOnly: boolean) => void;
  readonly onPlatformChange: (platform: CreatorPlatformFilter) => void;
  readonly onSceneToggle: (scene: string) => void;
  readonly onQueryChange: (query: string) => void;
  readonly onFavoritesOnlyToggle: () => void;
  readonly onSortChange: (sort: CreatorSortMode) => void;
  readonly onReset: () => void;
}

/**
 * 渲染不透明底色的博主筛选与检索控制台。
 * @param props 筛选条件、动态计数与交互回调函数。
 * @returns 组合赛道、平台、热词、搜索与排序的筛选面板。
 */
export const CreatorFiltersBar = memo(function CreatorFiltersBar(props: CreatorFiltersBarProps) {
  /** filters、categoryCounts 与 platformCounts 驱动各按钮组激活状态与人数徽标。 */
  const { filters, categoryCounts, platformCounts } = props;

  return (
    <section className="cr-panel cr-filters-panel" aria-label="博主筛选与检索">
      <div className="cr-filter-row cr-filter-row--between">
        <div className="cr-category-group" role="group" aria-label="博主一级赛道分类">
          {CATEGORY_OPTIONS.map((option) => (
            <FilterChip
              key={option.id}
              active={filters.category === option.id}
              count={categoryCounts[option.id]}
              onToggle={() => props.onCategoryChange(option.id)}
            >
              {option.label}
            </FilterChip>
          ))}
        </div>
        <div className="cr-row-actions">
          {filters.category !== 'all' && (
            <Checkbox
              className="cr-checkbox-label"
              checked={filters.primaryOnly}
              onChange={props.onPrimaryOnlyChange}
              label="仅看主攻本赛道"
            />
          )}
          <FilterChip
            active={filters.favoritesOnly}
            count={props.favoriteCount}
            onToggle={props.onFavoritesOnlyToggle}
          >
            仅看已收藏
          </FilterChip>
        </div>
      </div>

      <div className="cr-filter-row cr-filter-row--between">
        <div className="cr-inline-group">
          <span className="cr-group-label">活跃平台</span>
          <div className="cr-pill-group" role="group" aria-label="按平台筛选">
            <FilterChip
              active={filters.platform === 'all'}
              count={platformCounts.all}
              onToggle={() => props.onPlatformChange('all')}
            >
              全部
            </FilterChip>
            {CREATOR_PLATFORMS.map((platform) => (
              <FilterChip
                key={platform}
                active={filters.platform === platform}
                count={platformCounts[platform]}
                onToggle={() => props.onPlatformChange(platform)}
              >
                <PlatformIcon platform={platform} size={16} />
                <span>{CREATOR_PLATFORM_META[platform].shortLabel}</span>
              </FilterChip>
            ))}
          </div>
        </div>
        <div className="cr-search-sort">
          <div className="cr-search-box">
            <Input
              type="text"
              controlSize="sm"
              value={filters.query}
              onChange={(event) => props.onQueryChange(event.target.value)}
              placeholder="搜昵称、别称或专长（如 超鬼王 / 顺位寮）…"
              aria-label="搜索博主"
              leading={<UiIcon name="search" size="xs" />}
              trailing={
                filters.query.length > 0 ? (
                  <IconButton
                    label="清空搜索关键词"
                    icon="close"
                    size="xs"
                    onClick={() => props.onQueryChange('')}
                  />
                ) : undefined
              }
            />
          </div>
          <div className="cr-sort-label">
            <span>排序</span>
            <ChoiceMenu<CreatorSortMode>
              size="sm"
              className="cr-sort-select"
              ariaLabel="博主列表排序"
              value={filters.sort}
              onChange={props.onSortChange}
              options={SORT_OPTIONS}
            />
          </div>
        </div>
      </div>

      <div className="cr-filter-row cr-filter-row--between cr-filter-row--scenes">
        <div className="cr-inline-group cr-inline-group--grow">
          <span className="cr-group-label">场景热词</span>
          <div className="cr-pill-group" role="group" aria-label="高频玩法热词筛选">
            {CREATOR_HOT_SCENES.map((scene) => (
              <FilterChip
                key={scene}
                active={filters.scene === scene}
                onToggle={() => props.onSceneToggle(scene)}
              >
                {scene}
              </FilterChip>
            ))}
          </div>
        </div>
        <div className="cr-reset-slot">
          {props.hasActiveFilters && (
            <Button size="sm" variant="secondary" onClick={props.onReset}>
              重置筛选
            </Button>
          )}
        </div>
      </div>
    </section>
  );
});
