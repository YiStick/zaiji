/** @file +15 满级整理紧凑 5 格交互式指标条：融合待检保留统计与四档严重度筛选，消除重复色块。 */
import { memo, useMemo } from 'react';
import { Button } from '@zaiji/ui';
import type { RuleAnalysisSummary, RuleEvaluationRow } from '../model/rule-preset-engine';
import type { RuleDiscardFilters } from '../model/rule-preset-filter';
import '../styles/discard-kpi-strip.css';

/** DiscardSummary 的输入契约。 */
interface DiscardSummaryProps {
  readonly rows: readonly RuleEvaluationRow[];
  readonly summary: RuleAnalysisSummary;
  readonly kept: readonly string[];
  readonly totalCandidates: number;
  readonly strongCount: number;
  readonly moderateCount: number;
  readonly redundancyCount: number;
  readonly severity: RuleDiscardFilters['severity'];
  readonly onSeverityChange: (next: RuleDiscardFilters['severity']) => void;
}

/**
 * 展示紧凑 2 行 5 格指标条：其中全部候选与三档弃置卡本身即为严重度筛选开关，保留卡只读展示明细。
 * 勾选复核项时不重渲染，避免重复扫描全量评估行。
 * @param props 分析结果、汇总指标、手动保留列表、三档数量与严重度切换回调。
 * @returns 5 列紧凑交互式指标概览与未读全提醒。
 */
export const DiscardSummary = memo(function DiscardSummary({
  rows,
  summary,
  kept,
  totalCandidates,
  strongCount,
  moderateCount,
  redundancyCount,
  severity,
  onSeverityChange,
}: DiscardSummaryProps) {
  /** unreadState 仅随分析结果变化重算，避免单次交互遍历全表。 */
  const unreadState = useMemo(
    () => rows.some((row) => row.status === 'needs-data' && typeof row.soul.inPlan !== 'boolean'),
    [rows],
  );
  const totalKeep = summary.keepCount + summary.protectedCount + kept.length;

  return (
    <>
      <div className="discard-kpi-strip" role="group" aria-label="满级整理指标概览">
        <Button
          size="auto"
          variant="ghost"
          active={severity === ''}
          className={`discard-kpi-card discard-kpi-card--action discard-kpi-card--all${severity === '' ? ' active' : ''}`}
          aria-label={`全部候选 ${totalCandidates} 件，+15 待检 ${summary.totalAnalyzed} 件`}
          onClick={() => onSeverityChange('')}
        >
          <span className="discard-kpi-head">
            <span>全部候选</span>
            <strong>{totalCandidates}</strong>
          </span>
          <span className="discard-meta discard-kpi-meta">
            <span>待检 {summary.totalAnalyzed}</span>
            <span aria-hidden="true">·</span>
            <span>已跳过方案中 {summary.skippedInPlan} 件</span>
          </span>
        </Button>

        <div className="discard-kpi-card discard-kpi-card--success">
          <span className="discard-kpi-head">
            <span>核心 / 基础保留</span>
            <strong>{totalKeep}</strong>
          </span>
          <span className="discard-meta discard-kpi-meta">
            规则留 {summary.keepCount} · 保护 {summary.protectedCount} · 手动 {kept.length}
          </span>
        </div>

        <Button
          size="auto"
          variant="ghost"
          active={severity === 'strong'}
          className={`discard-kpi-card discard-kpi-card--action discard-kpi-card--danger${severity === 'strong' ? ' active' : ''}`}
          aria-label={`强烈建议弃置 ${strongCount} 件`}
          onClick={() => onSeverityChange('strong')}
        >
          <span className="discard-kpi-head">
            <span>强烈建议弃置</span>
            <strong>{strongCount}</strong>
          </span>
          <span className="discard-meta discard-kpi-meta">0~1次或瘸腿未全中</span>
        </Button>

        <Button
          size="auto"
          variant="ghost"
          active={severity === 'moderate'}
          className={`discard-kpi-card discard-kpi-card--action discard-kpi-card--amber${severity === 'moderate' ? ' active' : ''}`}
          aria-label={`一般建议弃置 ${moderateCount} 件`}
          onClick={() => onSeverityChange('moderate')}
        >
          <span className="discard-kpi-head">
            <span>一般建议弃置</span>
            <strong>{moderateCount}</strong>
          </span>
          <span className="discard-meta discard-kpi-meta">满腿中2次 / 准达标瘸腿</span>
        </Button>

        <Button
          size="auto"
          variant="ghost"
          active={severity === 'redundancy'}
          className={`discard-kpi-card discard-kpi-card--action discard-kpi-card--mild${severity === 'redundancy' ? ' active' : ''}`}
          aria-label={`轻度建议弃置（同款冗余） ${redundancyCount} 件`}
          onClick={() => onSeverityChange('redundancy')}
        >
          <span className="discard-kpi-head">
            <span>轻度建议弃置</span>
            <strong>{redundancyCount}</strong>
          </span>
          <span className="discard-meta discard-kpi-meta">中3次同款冗余</span>
        </Button>
      </div>

      {summary.needsDataCount > 0 && (
        <p className="notice" role="status">
          有 {summary.needsDataCount} 件御魂信息未读全，本次已跳过。
          {unreadState && '部分御魂的方案占用状态未读取，无法确认是否在方案中。'}
          请重新读取角色后再分析。
        </p>
      )}
    </>
  );
});
