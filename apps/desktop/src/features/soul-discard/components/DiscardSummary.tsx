/** @file +15 满级整理顶部 5 指标概览条：待检总数、核心/基础保留、强烈/一般/轻度（同款冗余）三档弃置。 */
import { memo, useMemo } from 'react';
import type { RuleAnalysisSummary, RuleEvaluationRow } from '../model/rule-preset-engine';

/** DiscardSummary 的输入契约。 */
interface DiscardSummaryProps {
  readonly rows: readonly RuleEvaluationRow[];
  readonly summary: RuleAnalysisSummary;
  readonly kept: readonly string[];
  readonly strongCount: number;
  readonly moderateCount: number;
  readonly redundancyCount: number;
}

/**
 * 展示 +15 满级整理的 5 张语义色卡，清晰区分保留件与强烈/一般/轻度（同款冗余）三档弃置候选。
 * 勾选复核项时不重渲染，避免重复扫描全量评估行。
 * @param props 分析结果、汇总指标、手动保留列表及三档候选数量。
 * @returns 5 列指标概览与未读全提醒。
 */
export const DiscardSummary = memo(function DiscardSummary({
  rows,
  summary,
  kept,
  strongCount,
  moderateCount,
  redundancyCount,
}: DiscardSummaryProps) {
  /** unreadState 仅随分析结果变化重算，避免单次交互遍历全表。 */
  const unreadState = useMemo(
    () => rows.some((row) => row.status === 'needs-data' && typeof row.soul.inPlan !== 'boolean'),
    [rows],
  );
  const totalKeep = summary.keepCount + summary.protectedCount + kept.length;

  return (
    <>
      <div className="discard-kpi-strip" aria-label="满级整理指标概览">
        <div className="discard-kpi-card">
          <span>+15 六星待检</span>
          <strong>{summary.totalAnalyzed} 件</strong>
          <span className="discard-meta">已跳过方案中 {summary.skippedInPlan} 件</span>
        </div>
        <div className="discard-kpi-card discard-kpi-card--success">
          <span>核心 / 基础保留</span>
          <strong>{totalKeep} 件</strong>
          <span className="discard-meta">
            规则留 {summary.keepCount} · 保护 {summary.protectedCount} · 手动 {kept.length}
          </span>
        </div>
        <div className="discard-kpi-card discard-kpi-card--danger">
          <span>强烈建议弃置</span>
          <strong>{strongCount} 件</strong>
          <span className="discard-meta">0~1次或瘸腿未全中</span>
        </div>
        <div className="discard-kpi-card discard-kpi-card--amber">
          <span>一般建议弃置</span>
          <strong>{moderateCount} 件</strong>
          <span className="discard-meta">满腿中2次 / 准达标瘸腿</span>
        </div>
        <div className="discard-kpi-card discard-kpi-card--mild">
          <span>轻度建议弃置</span>
          <strong>{redundancyCount} 件</strong>
          <span className="discard-meta">中3次同款冗余</span>
        </div>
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
