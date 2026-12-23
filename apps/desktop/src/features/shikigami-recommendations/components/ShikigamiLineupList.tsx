/** @file 式神详情弹框中的适配阵容来源列表，支持按场景筛选、展开配装说明与复制阵容码。 */
import { useMemo, useState } from 'react';
import { Button, CopyButton, FilterChip } from '@zaiji/ui';
import type {
  ShikigamiCategoryId,
  ShikigamiCategoryStat,
  ShikigamiLineupReference,
} from '../model/recommendation-types';

/** 适配阵容列表仅消费当前式神的阵容引用与场景汇总。 */
interface ShikigamiLineupListProps {
  /** 该式神出场的全部推荐阵容来源。 */
  readonly lineups: readonly ShikigamiLineupReference[];
  /** 用于提供快捷场景筛选标签。 */
  readonly categoryStats: readonly ShikigamiCategoryStat[];
}

/**
 * 渲染适配阵容来源列表，允许用户在弹框内按场景过滤并就地展开构成与说明。
 * @param props 阵容列表与场景汇总。
 * @returns 可展开查看和复制阵容码的来源区块。
 */
export function ShikigamiLineupList({ lineups, categoryStats }: ShikigamiLineupListProps) {
  /** activeCategory 控制弹框内阵容来源的场景筛选。 */
  const [activeCategory, setActiveCategory] = useState<ShikigamiCategoryId | 'all'>('all');
  /** expandedIds 记录已展开查看详细构成的阵容编号集合。 */
  const [expandedIds, setExpandedIds] = useState<ReadonlySet<string>>(() => new Set());

  /** filteredLineups 根据所选场景过滤展示条目。 */
  const filteredLineups = useMemo(
    () =>
      activeCategory === 'all'
        ? lineups
        : lineups.filter((lineup) => lineup.categoryId === activeCategory),
    [activeCategory, lineups],
  );

  /**
   * 切换单条阵容的展开/收起状态。
   * @param lineupId 目标阵容稳定编号。
   * @returns 无返回值。
   */
  function toggleExpand(lineupId: string): void {
    setExpandedIds((previous) => {
      const next = new Set(previous);
      if (next.has(lineupId)) next.delete(lineupId);
      else next.add(lineupId);
      return next;
    });
  }

  return (
    <section className="shikigami-detail-section" aria-label="适配推荐阵容来源">
      <div className="shikigami-detail-lineups-head">
        <h3>适配阵容来源（{filteredLineups.length} 套）</h3>
      </div>

      {categoryStats.length > 1 && (
        <div className="shikigami-rec-chip-group" role="group" aria-label="按场景筛选适配阵容">
          <FilterChip
            active={activeCategory === 'all'}
            count={lineups.length}
            onToggle={() => setActiveCategory('all')}
          >
            全部
          </FilterChip>
          {categoryStats.map((stat) => (
            <FilterChip
              key={stat.categoryId}
              active={activeCategory === stat.categoryId}
              count={stat.count}
              onToggle={() => setActiveCategory(stat.categoryId)}
            >
              {stat.categoryTitle}
            </FilterChip>
          ))}
        </div>
      )}

      <div className="shikigami-detail-lineups">
        {filteredLineups.map((lineup) => {
          /** isExpanded 决定是否渲染成员构成与操作说明详情。 */
          const isExpanded = expandedIds.has(lineup.lineupId);
          return (
            <article key={lineup.lineupId} className="shikigami-detail-lineup">
              <div className="shikigami-detail-lineup-top">
                <h4 className="shikigami-detail-lineup-title">{lineup.title}</h4>
                <div className="shikigami-detail-lineup-actions">
                  <Button
                    size="sm"
                    variant="secondary"
                    aria-expanded={isExpanded}
                    onClick={() => toggleExpand(lineup.lineupId)}
                  >
                    {isExpanded ? '收起说明' : '展开配置'}
                  </Button>
                  {lineup.schemeCode && (
                    <CopyButton value={lineup.schemeCode} label="复制阵容码" variant="primary" />
                  )}
                </div>
              </div>

              <div className="shikigami-detail-lineup-meta">
                <span>
                  {lineup.categoryTitle} · {lineup.difficulty} 星
                </span>
                <span>行动：{lineup.memberAction}</span>
                {lineup.memberSkills && <span>原稿技能要求：{lineup.memberSkills}</span>}
                {lineup.isAlternative && <span>备选替换位</span>}
                {lineup.copyCountInLineup > 1 && <span>需上场 {lineup.copyCountInLineup} 只</span>}
              </div>

              {isExpanded && (
                <div className="shikigami-detail-lineup-body">
                  <p>
                    <strong>阵容构成：</strong>
                    {lineup.composition || '原稿未注明成员构成，请核对阵容码。'}
                  </p>
                  <p>
                    <strong>配置说明：</strong>
                    {lineup.notes || '暂无补充操作说明。'}
                  </p>
                </div>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}
