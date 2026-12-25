/** @file 桌崽图鉴筛选与搜索条：委托 @zaiji/ui FilterToolbar、FilterChip、SearchBar 与 Badge，随内容自然滚动。 */
import { Badge, FilterChip, FilterToolbar, SearchBar } from '@zaiji/ui';

/** 稀有度筛选取值类型。 */
export type PetRarityFilter = 'all' | 'UR' | 'SP' | 'SSR' | 'SR' | 'R' | 'N' | 'collab';

/** 本地安装状态筛选取值类型。 */
export type PetStatusFilter = 'all' | 'installed' | 'not-installed';

/** 稀有度胶囊定义表。 */
const rarityOptions: ReadonlyArray<{ readonly key: PetRarityFilter; readonly label: string }> = [
  { key: 'all', label: '全部' },
  { key: 'UR', label: 'UR' },
  { key: 'SP', label: 'SP' },
  { key: 'SSR', label: 'SSR' },
  { key: 'SR', label: 'SR' },
  { key: 'R', label: 'R' },
  { key: 'N', label: 'N' },
  { key: 'collab', label: '联动' },
];

/** PetFilterBar 的输入与回调契约。 */
interface PetFilterBarProps {
  /** 当前选中的稀有度筛选。 */
  readonly rarity: PetRarityFilter;
  /** 当前选中的本地状态筛选。 */
  readonly status: PetStatusFilter;
  /** 当前搜索关键词。 */
  readonly query: string;
  /** 已下载式神数量（用于标签计数）。 */
  readonly installedCount: number;
  /** 筛选后命中条数。 */
  readonly matchedCount: number;
  /** 更新稀有度筛选。 */
  readonly onRarityChange: (next: PetRarityFilter) => void;
  /** 更新本地状态筛选。 */
  readonly onStatusChange: (next: PetStatusFilter) => void;
  /** 更新搜索词。 */
  readonly onQueryChange: (next: string) => void;
}

/**
 * 渲染桌崽图鉴筛选与搜索工具条，任一条件变更由父组件重置页码。
 * @param props 当前筛选值、计数及更新回调。
 * @returns 筛选工具栏。
 */
export function PetFilterBar({
  rarity,
  status,
  query,
  installedCount,
  matchedCount,
  onRarityChange,
  onStatusChange,
  onQueryChange,
}: PetFilterBarProps) {
  /** statusTabs 动态展示已下载数量，便于用户快速定位本地桌崽。 */
  const statusTabs: ReadonlyArray<{ readonly key: PetStatusFilter; readonly label: string }> = [
    { key: 'all', label: '全部' },
    { key: 'installed', label: `已下载 ${installedCount}` },
    { key: 'not-installed', label: '未下载' },
  ];
  const hasActiveFilters = rarity !== 'all' || status !== 'all' || Boolean(query.trim());

  return (
    <FilterToolbar
      className="pet-filter-bar"
      hasActiveFilters={hasActiveFilters}
      onReset={() => {
        onRarityChange('all');
        onStatusChange('all');
        onQueryChange('');
      }}
      filters={
        <div className="pet-filter-groups">
          <div className="pet-pill-group" role="group" aria-label="按稀有度筛选">
            {rarityOptions.map((option) => (
              <FilterChip
                key={option.key}
                active={rarity === option.key}
                onToggle={() => onRarityChange(option.key)}
              >
                {option.label}
              </FilterChip>
            ))}
          </div>
          <div className="pet-pill-group" role="group" aria-label="按本地状态筛选">
            {statusTabs.map((tab) => (
              <FilterChip
                key={tab.key}
                active={status === tab.key}
                onToggle={() => onStatusChange(tab.key)}
              >
                {tab.label}
              </FilterChip>
            ))}
          </div>
        </div>
      }
      trailing={
        <div className="pet-filter-trailing">
          <SearchBar
            className="pet-search-input"
            ariaLabel="搜索式神或皮肤"
            placeholder="搜索式神或皮肤名称…"
            value={query}
            onChange={onQueryChange}
          />
          <Badge tone="neutral">共 {matchedCount} 位式神</Badge>
        </div>
      }
    />
  );
}
