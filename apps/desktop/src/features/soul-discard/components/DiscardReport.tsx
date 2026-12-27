/** @file 展示 v2 +15 满级规则报告：融合顶栏操作、交互式 KPI 严重度条、号位批操作与分页卡片网格。 */
import { useCallback, type ReactNode } from 'react';
import { Button, ListPagination } from '@zaiji/ui';
import type { AccountSnapshot } from '../../../shared/types/account-types';
import { useDiscardReportState } from '../hooks/useDiscardReportState';
import type { DiscardReportStateSnapshot } from '../hooks/useDiscardReportState';
import type { RuleAnalysisSummary, RuleEvaluationRow } from '../model/rule-preset-engine';
import type { RuleDiscardFilters } from '../model/rule-preset-filter';
import type { SoulRulePreset } from '../model/rule-preset-types';
import { DiscardBatchDialog } from './DiscardBatchDialog';
import { DiscardFilters } from './DiscardFilters';
import { DiscardSoulCard } from './DiscardSoulCard';
import { DiscardSummary } from './DiscardSummary';
export type { DiscardReportStateSnapshot } from '../hooks/useDiscardReportState';

/** 卡片分页支持的数量选项。 */
const CARD_PAGE_SIZES = [8, 9, 12] as const;

/** DiscardReport 的输入契约。 */
interface DiscardReportProps {
  readonly snapshot: AccountSnapshot;
  readonly rows: readonly RuleEvaluationRow[];
  readonly summary: RuleAnalysisSummary;
  readonly preset: SoulRulePreset;
  /** 可选顶部操作栏（当前档位、重新分析、调整规则与重读），合入统一控制卡减少垂直占用。 */
  readonly headerBar?: ReactNode;
  readonly initialSelectedIds?: readonly string[];
  readonly initialManualKeptIds?: readonly string[];
  readonly initialFilters?: RuleDiscardFilters;
  readonly onStateChange?: (state: DiscardReportStateSnapshot) => void;
}

/**
 * 根据候选行数、已评估满级总件数与方案跳过数生成空列表诚实提示，避免缓存恢复时把全达标误报为无 +15 御魂。
 * @param rowCount 当前载入的候选行数。
 * @param totalAnalyzed 本次评估的 +15 满级御魂总件数。
 * @param skippedInPlan 因处于御魂方案中而跳过的满级御魂数。
 * @returns 空结果区的可读说明文本。
 */
function resolveEmptyMessage(
  rowCount: number,
  totalAnalyzed: number,
  skippedInPlan: number,
): string {
  if (rowCount > 0 || totalAnalyzed > 0) {
    return '当前筛选条件下没有建议弃置的满级御魂；可放宽条件或前往「御魂规则」调整档位。';
  }
  if (skippedInPlan > 0) {
    return '方案中的满级御魂已全部跳过，本次没有需要分析的御魂。';
  }
  return '当前角色没有 +15 满级御魂。';
}

/**
 * 渲染满级整理报告主体：统一紧凑控制卡（顶栏 + 交互式 KPI + 号位/批操作 + 6 维筛选网格）与分页卡片。
 * 使用独立状态 Hook 的稳定回调配合子组件 memo，确保单卡勾选只重渲染当前卡片。
 * @param props 快照、规则评估条目、汇总统计、顶栏插槽与方案引用。
 * @returns 满级整理报告视图。
 */
export function DiscardReport({
  snapshot,
  rows,
  summary,
  preset,
  headerBar,
  initialSelectedIds,
  initialManualKeptIds,
  initialFilters,
  onStateChange,
}: DiscardReportProps) {
  const {
    session,
    filters,
    selectedSet,
    keptSet,
    counts,
    filtered,
    pageRows,
    current,
    size,
    dialog,
    setPage,
    toggleSelect,
    toggleKeep,
    updateFilters,
    clearSelection,
    undoManualKept,
    handleCardSize,
    openDialog,
    closeDialog,
  } = useDiscardReportState({
    rows,
    initialSelectedIds,
    initialManualKeptIds,
    initialFilters,
    onStateChange,
  });

  const handleSeverityChange = useCallback(
    (severity: RuleDiscardFilters['severity']) => {
      updateFilters({ ...filters, severity });
    },
    [filters, updateFilters],
  );

  const batchActions = (
    <div className="discard-actions discard-batch-inline">
      <span className="discard-batch-count">
        当前筛选 {filtered.length} 件 · 已选 {session.selected.length} 件
      </span>
      <Button
        size="sm"
        variant="primary"
        className="primary"
        disabled={!session.selected.length}
        onClick={openDialog}
      >
        复核已选 ({session.selected.length})
      </Button>
      <Button
        size="sm"
        variant="secondary"
        className="outline"
        disabled={!session.selected.length}
        onClick={clearSelection}
      >
        清空选择
      </Button>
      {session.kept.length > 0 && (
        <Button size="sm" variant="secondary" className="outline" onClick={undoManualKept}>
          撤销本次保留（{session.kept.length}）
        </Button>
      )}
    </div>
  );

  return (
    <>
      <div className="discard-panel discard-control-panel">
        {headerBar}
        <DiscardSummary
          rows={rows}
          summary={summary}
          kept={session.kept}
          totalCandidates={counts.total}
          strongCount={counts.strong}
          moderateCount={counts.moderate}
          redundancyCount={counts.redundancy}
          severity={filters.severity}
          onSeverityChange={handleSeverityChange}
        />
        <DiscardFilters value={filters} onChange={updateFilters} batchActions={batchActions} />
      </div>

      <div className="discard-soul-grid">
        {pageRows.map((row) => (
          <DiscardSoulCard
            key={`${row.uid}-${row.order}`}
            row={row}
            selected={selectedSet.has(row.uid)}
            kept={keptSet.has(row.uid)}
            onSelect={toggleSelect}
            onKeep={toggleKeep}
          />
        ))}
      </div>

      {!filtered.length && (
        <p className="empty-reading">
          {resolveEmptyMessage(rows.length, summary.totalAnalyzed, summary.skippedInPlan)}
        </p>
      )}

      <ListPagination
        className="pagination"
        total={filtered.length}
        page={current + 1}
        pageSize={size}
        onPageChange={(nextPage) => setPage(nextPage - 1)}
        pageSizeOptions={CARD_PAGE_SIZES}
        onPageSizeChange={(next) => {
          if (next === 8 || next === 9 || next === 12) handleCardSize(next);
        }}
        hideOnSinglePage
      />

      {dialog && (
        <DiscardBatchDialog
          snapshot={snapshot}
          rows={rows}
          selected={session.selected}
          preset={preset}
          onClose={closeDialog}
        />
      )}
    </>
  );
}
