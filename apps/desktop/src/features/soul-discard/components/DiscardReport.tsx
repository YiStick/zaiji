/** @file 展示 v2 +15 满级规则报告、双色分级筛选、人工保留与整批复核。 */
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
  readonly initialSelectedIds?: readonly string[];
  readonly initialManualKeptIds?: readonly string[];
  readonly initialFilters?: RuleDiscardFilters;
  readonly onStateChange?: (state: DiscardReportStateSnapshot) => void;
}

/** 根据总行数与方案跳过数生成空列表提示，避免嵌套三元表达式。 */
function resolveEmptyMessage(rowCount: number, skippedInPlan: number): string {
  if (rowCount > 0) {
    return '当前筛选条件下没有建议弃置的满级御魂；可放宽条件或前往「御魂规则」调整档位。';
  }
  if (skippedInPlan > 0) {
    return '方案中的满级御魂已全部跳过，本次没有需要分析的御魂。';
  }
  return '当前角色没有 +15 满级御魂。';
}

/**
 * 渲染满级整理报告主体：5 指标三色概览、增强筛选、分页卡片网格与整批复核。
 * 使用独立状态 Hook 的稳定回调配合子组件 memo，确保单卡勾选只重渲染当前卡片。
 * @param props 快照、规则评估条目、汇总统计与方案引用。
 * @returns 满级整理报告视图。
 */
export function DiscardReport({
  snapshot,
  rows,
  summary,
  preset,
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

  return (
    <>
      <div className="discard-panel">
        <DiscardSummary
          rows={rows}
          summary={summary}
          kept={session.kept}
          strongCount={counts.strong}
          moderateCount={counts.moderate}
          redundancyCount={counts.redundancy}
        />
        <DiscardFilters value={filters} counts={counts} onChange={updateFilters} />
        <div className="discard-actions discard-batch-actions">
          <span>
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
        <p className="empty-reading">{resolveEmptyMessage(rows.length, summary.skippedInPlan)}</p>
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
