/** @file 板块三下半区左侧：套装搜索、生态分类筛选与最多三套叠加对比勾选列表。 */
import { memo, useMemo, useState } from 'react';
import { Button, Input } from '@zaiji/ui';
import { formatDisplayNumber } from '../../../shared/number-format';
import type { RadarSuitEcosystem, SuitRadarReport } from '../model/radar-types';
import { CompactSuitBadge } from './CompactSuitBadge';

/** 套装列表入参。 */
export interface RadarSuitListProps {
  /** 18 套核心主流套装雷达报告。 */
  readonly coreSuits: readonly SuitRadarReport[];
  /** 全部已持有普通套装雷达报告。 */
  readonly allOwnedSuits: readonly SuitRadarReport[];
  /** 当前选中的套装编号。 */
  readonly activeSuitId: string;
  /** 已勾选用于叠加对比的套装编号（最多 3 个）。 */
  readonly compareSuitIds: readonly string[];
  /** 切换当前主查看套装。 */
  readonly onSelectSuit: (suitId: string) => void;
  /** 勾选或取消对比套装。 */
  readonly onToggleCompare: (suitId: string) => void;
}

/** 生态筛选项定义。 */
const ECO_FILTERS: ReadonlyArray<{ id: 'all' | RadarSuitEcosystem; label: string }> = [
  { id: 'all', label: '全部' },
  { id: 'output', label: '输出' },
  { id: 'speed_support', label: '速度功能' },
  { id: 'control', label: '控制' },
  { id: 'counter_defense', label: '防御盾' },
];

/** 单行套装条目（`React.memo` 隔离，切选中套装或切对比仅重渲染变更行）。 */
const RadarSuitRow = memo(function RadarSuitRow({
  suit,
  isActive,
  isCompared,
  compareFull,
  onSelectSuit,
  onToggleCompare,
}: {
  readonly suit: SuitRadarReport;
  readonly isActive: boolean;
  readonly isCompared: boolean;
  readonly compareFull: boolean;
  readonly onSelectSuit: (suitId: string) => void;
  readonly onToggleCompare: (suitId: string) => void;
}) {
  return (
    <div className="sa-radar-suit-row">
      <Button
        size="auto"
        variant="ghost"
        className={isActive ? 'sa-radar-suit-btn is-active' : 'sa-radar-suit-btn'}
        onClick={() => onSelectSuit(suit.suitId)}
      >
        <CompactSuitBadge
          suitId={suit.suitId}
          suitName={suit.suitName}
          className="sa-radar-suit-name"
          labelClassName="sa-radar-suit-label"
        />
        <span className="sa-num sa-muted sa-radar-suit-score">
          {suit.formed && suit.overallProgress !== null
            ? `${formatDisplayNumber(suit.overallProgress, 0)}分`
            : '未成套'}
        </span>
      </Button>
      <Button
        size="xs"
        variant="ghost"
        className={isCompared ? 'sa-radar-cmp-btn is-selected' : 'sa-radar-cmp-btn'}
        disabled={compareFull}
        active={isCompared}
        onClick={() => onToggleCompare(suit.suitId)}
      >
        {isCompared ? '已比' : '对比'}
      </Button>
    </div>
  );
});

/**
 * 渲染御魂雷达左侧套装检索、生态筛选与三套对比列表。
 * @param props 套装列表数据与选中/对比回调。
 * @returns 左侧导航面板节点。
 */
export const RadarSuitList = memo(function RadarSuitList({
  coreSuits,
  allOwnedSuits,
  activeSuitId,
  compareSuitIds,
  onSelectSuit,
  onToggleCompare,
}: RadarSuitListProps) {
  /** search 为关键词，ecoFilter 为生态过滤，showAllOwned 控制查看 18 核心套或全持有套。 */
  const [search, setSearch] = useState('');
  const [ecoFilter, setEcoFilter] = useState<'all' | RadarSuitEcosystem>('all');
  const [showAllOwned, setShowAllOwned] = useState(false);

  const sourceList = showAllOwned ? allOwnedSuits : coreSuits;
  const keyword = search.trim();
  const filtered = useMemo(
    () =>
      sourceList.filter((suit) => {
        if (ecoFilter !== 'all' && suit.ecosystem !== ecoFilter) return false;
        if (keyword && !suit.suitName.includes(keyword)) return false;
        return true;
      }),
    [sourceList, ecoFilter, keyword],
  );
  const compareSet = useMemo(() => new Set(compareSuitIds), [compareSuitIds]);
  const isCompareFull = compareSuitIds.length >= 3;

  return (
    <div className="sa-radar-col">
      <Input
        type="search"
        controlSize="sm"
        className="sa-radar-search"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        placeholder="搜索套装名称..."
        aria-label="搜索套装名称"
      />
      <div className="sa-toolbar-row">
        <div className="sa-segmented" role="group" aria-label="套装范围">
          <Button
            size="xs"
            variant="ghost"
            className={!showAllOwned ? 'is-active' : undefined}
            active={!showAllOwned}
            onClick={() => setShowAllOwned(false)}
          >
            核心 ({coreSuits.length})
          </Button>
          <Button
            size="xs"
            variant="ghost"
            className={showAllOwned ? 'is-active' : undefined}
            active={showAllOwned}
            onClick={() => setShowAllOwned(true)}
          >
            全部持有 ({allOwnedSuits.length})
          </Button>
        </div>
      </div>
      <div className="sa-pill-row sa-radar-eco-pills">
        {ECO_FILTERS.map((filter) => (
          <Button
            key={filter.id}
            size="xs"
            variant={ecoFilter === filter.id ? 'primary' : 'secondary'}
            onClick={() => setEcoFilter(filter.id)}
          >
            {filter.label}
          </Button>
        ))}
      </div>
      <div className="sa-muted">已选叠加对比 {compareSuitIds.length}/3 套</div>
      <div className="sa-radar-suit-items">
        {filtered.length === 0 ? (
          <div className="sa-muted">当前筛选下没有匹配的套装。</div>
        ) : (
          filtered.map((suit) => {
            const isCompared = compareSet.has(suit.suitId);
            return (
              <RadarSuitRow
                key={suit.suitId}
                suit={suit}
                isActive={suit.suitId === activeSuitId}
                isCompared={isCompared}
                compareFull={isCompareFull && !isCompared}
                onSelectSuit={onSelectSuit}
                onToggleCompare={onToggleCompare}
              />
            );
          })
        )}
      </div>
    </div>
  );
});
