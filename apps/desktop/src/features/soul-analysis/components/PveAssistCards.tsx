/** @file 渲染 18 位常规 PVE 辅助式神卡片墙，支持分组、达标态与关键字筛选。 */
import { memo, useMemo, useState } from 'react';
import { GAME_RARITY_STYLES, RarityBadge, ShikigamiAvatar } from '@zaiji/game-assets';
import { Button, Input } from '@zaiji/ui';
import { shikigamiCatalog } from '../../../shared/catalog/shikigami-catalog';
import type { PveAssistCardResult, PveAssistPlanResult } from '../model/pve-types';
import { PveAssistPlanItem } from './PveAssistPlanItem';
import type { PveInspectPayload } from './pve-display-format';

/** 辅助卡片墙入参。 */
export interface PveAssistCardsProps {
  /** 全部已计算的辅助式神卡片结果（最多 18 位）。 */
  readonly cards: readonly PveAssistCardResult[];
  /** 数字展示小数位。 */
  readonly digits?: number;
  /** 点击「查看御魂」或「去提升」回调。 */
  readonly onInspect: (payload: PveInspectPayload) => void;
}

/** 分组筛选值与状态筛选值。 */
type GroupFilter = 'all' | 'core' | 'extended';
type StatusFilter = 'all' | 'below' | 'almost';

/** 判断某个辅助方案是否属于「差一点达标」（达标线的 90% 至 100% 区间）。 */
function isAlmostQualified(plan: PveAssistPlanResult): boolean {
  const { result } = plan;
  if (result.tier !== 'below' || result.qualifiedLine <= 0) return false;
  return result.value >= result.qualifiedLine * 0.9;
}

/** 单个辅助式神卡片（`React.memo` 隔离，搜索关键字或切换过滤条件时跳过未变卡片）。 */
const AssistHeroCard = memo(function AssistHeroCard({
  card,
  digits,
  onInspect,
}: {
  readonly card: PveAssistCardResult;
  readonly digits: number;
  readonly onInspect: (payload: PveInspectPayload) => void;
}) {
  const avatar = shikigamiCatalog[card.heroId]?.avatar ?? null;
  return (
    <article className="sa-panel">
      <header className="pve-assist-head">
        <div className="pve-hero-identity">
          <ShikigamiAvatar src={avatar} name={card.heroName} className="pve-avatar-sm" />
          <div>
            <h3>{card.heroName}</h3>
            <span className="sa-muted">
              {Object.hasOwn(GAME_RARITY_STYLES, card.rarity) ? (
                <RarityBadge rarity={card.rarity} size="sm" />
              ) : (
                card.rarity
              )}{' '}
              · {card.roleTag}
            </span>
          </div>
        </div>
        <span className="pve-mode-tag">{card.group === 'core' ? '经典核心' : '生态补充'}</span>
      </header>

      <div className="pve-assist-plans">
        {card.plans.map((plan) => (
          <PveAssistPlanItem
            key={plan.planId}
            heroName={card.heroName}
            plan={plan}
            digits={digits}
            onInspect={onInspect}
          />
        ))}
      </div>
    </article>
  );
});

/**
 * 展示 18 位常规 PVE 辅助卡片（核心 8 位 + 补充 10 位），明确标注「总面板」与「御魂加成(+)」。
 * @param props 辅助卡片数据与交互回调。
 * @returns 带筛选条的辅助卡片墙。
 */
export const PveAssistCards = memo(function PveAssistCards({
  cards,
  digits = 2,
  onInspect,
}: PveAssistCardsProps) {
  const [groupFilter, setGroupFilter] = useState<GroupFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [query, setQuery] = useState('');

  const keyword = query.trim().toLowerCase();
  /** visibleCards 缓存过滤后的辅助卡片列表，避免非筛选状态变更时重复扫描。 */
  const visibleCards = useMemo(
    () =>
      cards.filter((card) => {
        if (groupFilter !== 'all' && card.group !== groupFilter) return false;
        if (
          keyword &&
          !card.heroName.toLowerCase().includes(keyword) &&
          !card.roleTag.toLowerCase().includes(keyword)
        ) {
          return false;
        }
        if (statusFilter === 'below') {
          return card.plans.some((p) => p.result.tier === 'below' || p.result.tier === 'empty');
        }
        if (statusFilter === 'almost') {
          return card.plans.some((p) => isAlmostQualified(p));
        }
        return true;
      }),
    [cards, groupFilter, statusFilter, keyword],
  );

  if (cards.length === 0) {
    return (
      <section className="sa-panel">
        <p className="sa-muted">暂无常规辅助计算结果，请点击上方「计算」求解全部 18 位常规辅助。</p>
      </section>
    );
  }

  return (
    <section className="pve-stack" aria-label="常规 PVE 辅助式神">
      <div className="sa-panel sa-toolbar-row">
        <div className="sa-segmented" role="group" aria-label="辅助分组筛选">
          <Button
            size="xs"
            variant="ghost"
            className={groupFilter === 'all' ? 'is-active' : ''}
            active={groupFilter === 'all'}
            onClick={() => setGroupFilter('all')}
          >
            全部（{cards.length}）
          </Button>
          <Button
            size="xs"
            variant="ghost"
            className={groupFilter === 'core' ? 'is-active' : ''}
            active={groupFilter === 'core'}
            onClick={() => setGroupFilter('core')}
          >
            核心八位
          </Button>
          <Button
            size="xs"
            variant="ghost"
            className={groupFilter === 'extended' ? 'is-active' : ''}
            active={groupFilter === 'extended'}
            onClick={() => setGroupFilter('extended')}
          >
            生态补充十位
          </Button>
        </div>

        <div className="sa-segmented" role="group" aria-label="达标状态筛选">
          <Button
            size="xs"
            variant="ghost"
            className={statusFilter === 'all' ? 'is-active' : ''}
            active={statusFilter === 'all'}
            onClick={() => setStatusFilter('all')}
          >
            全部状态
          </Button>
          <Button
            size="xs"
            variant="ghost"
            className={statusFilter === 'below' ? 'is-active' : ''}
            active={statusFilter === 'below'}
            onClick={() => setStatusFilter('below')}
          >
            未达标
          </Button>
          <Button
            size="xs"
            variant="ghost"
            className={statusFilter === 'almost' ? 'is-active' : ''}
            active={statusFilter === 'almost'}
            onClick={() => setStatusFilter('almost')}
          >
            差一点达标
          </Button>
        </div>

        <Input
          type="search"
          controlSize="sm"
          className="sa-speed-search"
          placeholder="搜索辅助式神或定位…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      <div className="pve-assist-grid">
        {visibleCards.map((card) => (
          <AssistHeroCard key={card.presetId} card={card} digits={digits} onInspect={onInspect} />
        ))}
      </div>
    </section>
  );
});
