/** @file 最终精准面板总览条：展示大号目标值、精确小数面板、99.9% 未满暴预警与生效套装徽章。 */
import { memo, useMemo } from 'react';
import { AssetImage } from '../../../shared/components/AssetImage';
import { useNumberFormat } from '../../../shared/hooks/useNumberFormat';
import { metrics, panelMetrics } from '../model/config';
import { critPrecisionState, formatCritPrecisionNote } from '../model/panel';
import type { PanelStats } from '../model/panel';
import type { ActiveSetSummary, Metric, SearchResult } from '../model/search-types';
import { summarizeActiveSets } from '../model/set-groups';

/** 面板总览条输入契约。 */
interface SolutionOverviewBarProps {
  /** 待展示的单套计算结果。 */
  readonly result: SearchResult;
  /** 排序目标指标。 */
  readonly metric: Metric;
  /** 可选当前按面板属性重排时的高亮字段。 */
  readonly highlightStat?: keyof PanelStats;
  /** 可选无障碍组标题。 */
  readonly ariaLabel?: string;
}

/** 格式化生效套装角标文案。 */
function formatSetBadgeText(item: ActiveSetSummary): string {
  if (item.fourPieceActive) return `${item.name} ×4`;
  if (item.bossTwoPieceActive) return `${item.name} 首领×2`;
  return `${item.name} ×${item.count}`;
}

/** 展示精准面板总览、暴击预警与生效套装徽章。 */
export const SolutionOverviewBar = memo(function SolutionOverviewBar({
  result,
  metric,
  highlightStat,
  ariaLabel = '最终精准面板',
}: SolutionOverviewBarProps) {
  const { formatNumber } = useNumberFormat();
  const definition = useMemo(() => metrics.find((item) => item.key === metric), [metric]);
  const activeSets = useMemo(
    () => result.activeSets ?? summarizeActiveSets(result.pieces),
    [result.activeSets, result.pieces],
  );
  const critState = critPrecisionState(result.panel.crit);
  const critNote = formatCritPrecisionNote(result.panel.crit);
  const scoreFactor = definition?.percent ? 100 : 1;
  const scoreText = `${formatNumber(result.value * scoreFactor)}${definition?.percent ? '%' : ''}`;
  const multiplier = result.damageMultiplier ?? 1;

  return (
    <div className="sc-overview" role="group" aria-label={ariaLabel}>
      <div className="sc-overview-top">
        <div className="sc-score-hero">
          <span className="sc-score-label">{definition?.targetName ?? '目标值'}</span>
          <strong className="sc-score-value">{scoreText}</strong>
          {multiplier > 1 && (
            <span className="sc-set-badge boss sc-num">×{multiplier.toFixed(2)} 对怪增伤</span>
          )}
          {critState === 'full' && (
            <span className="sc-crit-ok sc-num" title={critNote}>
              真满暴 {(result.panel.crit * 100).toFixed(2)}%
            </span>
          )}
        </div>
        <div className="sc-set-badges" aria-label="生效套装">
          {activeSets.length > 0 ? (
            activeSets.map((item) => (
              <span
                key={item.suitId}
                className={`sc-set-badge${item.isBoss ? ' boss' : ''}`}
                title={`${item.direction} · 穿戴 ${item.count} 件`}
              >
                <AssetImage
                  src={`/assets/souls/${item.suitId}.png`}
                  alt=""
                  aria-hidden="true"
                  width={18}
                  height={18}
                />
                <span>{formatSetBadgeText(item)}</span>
              </span>
            ))
          ) : (
            <span className="sc-set-badge">散件组合</span>
          )}
        </div>
      </div>

      {critState === 'near-full-white-hit' && (
        <div className="sc-crit-alert" role="alert">
          ⚠ {critNote}
        </div>
      )}

      <div className="sc-stat-strip">
        {panelMetrics.map((item) => {
          const key = item.key as keyof PanelStats;
          const factor = item.percent ? 100 : 1;
          const raw = result.panel[key] * factor;
          const isWarnCrit = key === 'crit' && critState === 'near-full-white-hit';
          const isSorted = highlightStat === key;
          const formatted = isWarnCrit ? raw.toFixed(2) : formatNumber(raw);
          const cellClass = `sc-stat-cell${isWarnCrit ? ' warn' : ''}${isSorted ? ' sorted' : ''}`;
          return (
            <div className={cellClass} key={key}>
              <span className="sc-stat-name">{item.name}</span>
              <span className="sc-stat-val">
                {formatted}
                {item.percent ? '%' : ''}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
});
