/** @file 单式神计算结果视图：实时进度条、Top 20 候选切换、游戏 9 项排序、全宽 1×8 面板与一行 6 件御魂明细。 */
import { memo, useMemo, useState } from 'react';
import { Button, ChoiceMenu, ProgressBarBlock } from '@zaiji/ui';
import { useNumberFormat } from '../../../shared/hooks/useNumberFormat';
import { metrics } from '../model/config';
import type { CachedCalculation } from '../model/result-cache';
import {
  buildResultCompletionNote,
  resolveResultSortLabel,
  RESULT_SORT_OPTIONS,
  sortSearchResults,
  type ResultSortKey,
} from '../model/result-sort';
import { maximumSearchResults } from '../model/search-ranking';
import type { SearchResult } from '../model/search-types';
import { CalculatorSoulPiece } from './CalculatorSoulPiece';
import { CandidateRankBar } from './CandidateRankBar';
import { SolutionOverviewBar } from './SolutionOverviewBar';

/** 游戏内 9 项结果排序下拉选项缓存。 */
const SORT_CHOICE_OPTIONS = RESULT_SORT_OPTIONS.map((item) => ({
  value: item.key,
  label: item.label,
}));

/** 工作台结果面板输入契约。 */
export interface WorkbenchResultPanelProps {
  readonly busy: boolean;
  readonly progress: { visited: number; checked: number } | null;
  readonly onCancel: () => void;
  readonly last: CachedCalculation | null;
  readonly changed: boolean;
  readonly persisted: boolean;
  readonly selectedIndex: number;
  readonly onSelectIndex: (index: number) => void;
}

/** 展示单式神计算进度、游戏 9 项排序、Top 20 候选切换与全宽面板 + 一行 6 件御魂明细。 */
export const WorkbenchResultPanel = memo(function WorkbenchResultPanel({
  busy,
  progress,
  onCancel,
  last,
  changed,
  persisted,
  selectedIndex,
  onSelectIndex,
}: WorkbenchResultPanelProps) {
  const { formatNumber } = useNumberFormat();
  /** 每次新计算产出结果时自动回到默认「评分最高」，避免沿用上一次的排序方式。 */
  const resultToken = last?.computedAt ?? '';
  const [sortState, setSortState] = useState<{ token: string; key: ResultSortKey }>({
    token: resultToken,
    key: 'score',
  });
  const sortKey: ResultSortKey = sortState.token === resultToken ? sortState.key : 'score';

  const baseResults: SearchResult[] = useMemo(() => {
    if (!last) return [];
    const list = last.outcome.results ?? (last.outcome.result ? [last.outcome.result] : []);
    return list.slice(0, maximumSearchResults);
  }, [last]);

  const sortedResults = useMemo(
    () => sortSearchResults(baseResults, sortKey),
    [baseResults, sortKey],
  );

  const activeMetric = last?.metric ?? 'damage';
  const metricDef = useMemo(() => metrics.find((i) => i.key === activeMetric), [activeMetric]);
  const safeIndex = sortedResults[selectedIndex] ? selectedIndex : 0;
  const activeResult = sortedResults[safeIndex] ?? null;
  const sortDesc =
    sortKey === 'score'
      ? `按${metricDef?.name ?? '目标值'}从高到低排列`
      : `按${resolveResultSortLabel(sortKey)}重排`;

  return (
    <div className="sc-result-column" aria-label="御魂计算结果工作区">
      {busy && (
        <div className="sc-progress-strip">
          <ProgressBarBlock
            variant="plain"
            className="sc-progress-bar-box"
            label="正在精确搜索最优御魂组合…"
            progressLabel="御魂计算进度"
            statusText={`已访问 ${(progress?.visited ?? 0).toLocaleString('zh-CN')} 个分支 · 已核验 ${(progress?.checked ?? 0).toLocaleString('zh-CN')} 套`}
            detail="正在执行无损剪枝搜索（上限 100 万分支），完成后自动展示前 20 套最优配装。"
          />
          <Button size="sm" variant="secondary" onClick={onCancel}>
            停止计算
          </Button>
        </div>
      )}

      {!last && !busy && (
        <section className="sc-empty-box">
          <h3>准备就绪，等待开始计算</h3>
          <p>配置式神、计算目标、套装组合与属性上下限后，点击「开始计算」即可查看精确配装。</p>
        </section>
      )}

      {last && (
        <section className="sc-card sc-result-surface" aria-label="计算结果详情">
          <div className="sc-card-head">
            <div>
              <h2 className="sc-card-title">
                {sortedResults.length > 0
                  ? `当前找到的 ${sortedResults.length} 套方案`
                  : '没有找到符合条件的方案'}
              </h2>
              <p className="sc-help">
                {last.accountLabel} · {last.heroLabel} · 已检查{' '}
                {last.outcome.checked.toLocaleString('zh-CN')} 组，{sortDesc}
              </p>
            </div>
            {sortedResults.length > 0 && (
              <div className="sc-result-sort">
                <span className="sc-result-sort-label">排序方式</span>
                <ChoiceMenu
                  size="sm"
                  ariaLabel="结果排序方式"
                  value={sortKey}
                  onChange={(next) => {
                    setSortState({ token: resultToken, key: next as ResultSortKey });
                    onSelectIndex(0);
                  }}
                  options={SORT_CHOICE_OPTIONS}
                />
              </div>
            )}
          </div>

          {changed && (
            <p className="notice">当前条件已修改，下方仍展示上次计算结果；重新计算后更新。</p>
          )}
          {!persisted && <p className="sc-help">本地存储不可用，本次结果仅在当前会话内保留。</p>}

          {sortedResults.length > 0 && (
            <>
              <CandidateRankBar
                results={sortedResults}
                activeIndex={safeIndex}
                onSelectIndex={onSelectIndex}
                sortKey={sortKey}
                metricPercent={Boolean(metricDef?.percent)}
                formatNumber={formatNumber}
              />

              {activeResult && (
                <>
                  <SolutionOverviewBar
                    result={activeResult}
                    metric={activeMetric}
                    highlightStat={sortKey === 'score' ? undefined : sortKey}
                    ariaLabel={`第 ${safeIndex + 1} 套面板`}
                  />
                  <div className="sc-piece-grid" aria-label="六槽位御魂明细">
                    {activeResult.pieces.map((soul, index) => (
                      <CalculatorSoulPiece
                        key={String(soul.uid ?? index)}
                        soul={soul}
                        position={index + 1}
                      />
                    ))}
                  </div>
                </>
              )}
            </>
          )}

          <p className="sc-help">
            {buildResultCompletionNote(
              sortedResults.length > 0,
              last.outcome.truncated,
              last.outcome.incomplete,
            )}
          </p>
        </section>
      )}
    </div>
  );
});
