/** @file 右侧单式神实时结果工作台：进度条、Top N 候选切换、基线差值对比与 6 槽位明细网格。 */
import { memo, useMemo } from 'react';
import { Button } from '@zaiji/ui';
import { useNumberFormat } from '../../../shared/hooks/useNumberFormat';
import type { BaselineLoadoutOption } from '../hooks/baseline-loadout';
import { metrics } from '../model/config';
import type { LoadoutImprovement } from '../model/loadout-improvement';
import type { CachedCalculation } from '../model/result-cache';
import { maximumSearchResults } from '../model/search-ranking';
import type { SearchResult } from '../model/search-types';
import { BaselineCompareBar } from './BaselineCompareBar';
import { CalculatorSoulPiece } from './CalculatorSoulPiece';
import { SolutionOverviewBar } from './SolutionOverviewBar';
import { SolutionWheelPreview } from './SolutionWheelPreview';

/** 工作台结果面板输入契约。 */
interface WorkbenchResultPanelProps {
  /** 搜索中状态与进度。 */
  readonly busy: boolean;
  readonly progress: { visited: number; checked: number } | null;
  readonly onCancel: () => void;
  /** 最近一次已完成计算结果及变更标记。 */
  readonly last: CachedCalculation | null;
  readonly changed: boolean;
  readonly persisted: boolean;
  /** 当前选中候选下标与切换操作。 */
  readonly selectedIndex: number;
  readonly onSelectIndex: (index: number) => void;
  /** 对比基线列表、当前基线与差值报告。 */
  readonly baselineOptions: readonly BaselineLoadoutOption[];
  readonly baselineId: string;
  readonly onBaselineChange: (id: string) => void;
  readonly comparison: LoadoutImprovement | null;
  /** 展开全部 15 套结果弹框。 */
  readonly onOpenDialog: () => void;
}

/** 生成搜索完整性提示文本，避免嵌套三元。 */
function buildCompletionNote(hasResults: boolean, truncated: boolean, incomplete: number): string {
  if (truncated) {
    if (hasResults) return '达到 100 万分支上限，仍有组合未检查；以下为已找到的最高分排名。';
    return '达到搜索上限且暂未找到达标方案，可放宽条件后重试。';
  }
  if (incomplete > 0) return `有 ${incomplete} 件御魂属性缺失未参与计算，建议重新读取账号。`;
  return '搜索已完成（无损剪枝已跳过不可能达标或入榜的分支）。';
}

/** 展示右侧单式神计算结果工作台。 */
export const WorkbenchResultPanel = memo(function WorkbenchResultPanel({
  busy,
  progress,
  onCancel,
  last,
  changed,
  persisted,
  selectedIndex,
  onSelectIndex,
  baselineOptions,
  baselineId,
  onBaselineChange,
  comparison,
  onOpenDialog,
}: WorkbenchResultPanelProps) {
  const { formatNumber } = useNumberFormat();
  const results: SearchResult[] = useMemo(() => {
    if (!last) return [];
    const list = last.outcome.results ?? (last.outcome.result ? [last.outcome.result] : []);
    return list.slice(0, maximumSearchResults);
  }, [last]);

  const activeMetric = last?.metric ?? 'damage';
  const metricDef = useMemo(
    () => metrics.find((item) => item.key === activeMetric),
    [activeMetric],
  );
  const safeIndex = results[selectedIndex] ? selectedIndex : 0;
  const activeResult = results[safeIndex] ?? null;

  return (
    <div className="sc-result-column" aria-label="御魂计算结果工作区">
      {busy && (
        <div className="sc-progress-strip" role="status" aria-live="polite">
          <div>
            <strong>正在精确搜索最优御魂组合…</strong>
            <div className="sc-progress-meta">
              <span>已访问 {(progress?.visited ?? 0).toLocaleString('zh-CN')} 个分支</span>
              <span>已核验 {(progress?.checked ?? 0).toLocaleString('zh-CN')} 套完整配装</span>
            </div>
          </div>
          <Button size="sm" variant="secondary" onClick={onCancel}>
            停止计算
          </Button>
        </div>
      )}

      {!last ? (
        <section className="sc-empty-box">
          <h3>准备就绪，等待开始计算</h3>
          <p>
            在左侧配置式神、计算目标、套装组合与上下限后，点击顶部「开始计算」即可在此实时查看前 15
            套精确配装与 6 槽位明细。
          </p>
        </section>
      ) : (
        <section className="sc-card" aria-label="计算结果详情">
          <div className="sc-card-head">
            <div>
              <h2 className="sc-card-title">
                {results.length > 0
                  ? `当前找到的 ${results.length} 套方案`
                  : '没有找到符合条件的方案'}
              </h2>
              <p className="sc-help">
                {last.accountLabel} · {last.heroLabel} · 已检查{' '}
                {last.outcome.checked.toLocaleString('zh-CN')} 组，按
                {metricDef?.name ?? '目标值'}从高到低排列
              </p>
            </div>
            <Button size="sm" variant="secondary" onClick={onOpenDialog}>
              展开全部方案
            </Button>
          </div>

          {changed && (
            <p className="notice">当前左侧条件已修改，下方仍展示上次计算结果；重新计算后更新。</p>
          )}
          {!persisted && <p className="sc-help">本地存储不可用，本次结果仅在当前会话内保留。</p>}

          {results.length > 0 && (
            <>
              <div className="sc-candidate-bar" role="tablist" aria-label="候选方案切换">
                {results.map((entry, index) => {
                  const factor = metricDef?.percent ? 100 : 1;
                  const score = `${formatNumber(entry.value * factor)}${metricDef?.percent ? '%' : ''}`;
                  return (
                    <Button
                      key={index}
                      variant="ghost"
                      size="auto"
                      role="tab"
                      aria-selected={index === safeIndex}
                      className={`sc-cand-tab${index === safeIndex ? ' active' : ''}`}
                      onClick={() => onSelectIndex(index)}
                    >
                      <strong>#{index + 1}</strong>
                      <span>{score}</span>
                    </Button>
                  );
                })}
              </div>

              <BaselineCompareBar
                baselineOptions={baselineOptions}
                baselineId={baselineId}
                onBaselineChange={onBaselineChange}
                comparison={comparison}
                metricIsPercent={Boolean(metricDef?.percent)}
              />

              {activeResult && (
                <>
                  <SolutionWheelPreview result={activeResult} />
                  <SolutionOverviewBar
                    result={activeResult}
                    metric={activeMetric}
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
            {buildCompletionNote(
              results.length > 0,
              last.outcome.truncated,
              last.outcome.incomplete,
            )}
          </p>
        </section>
      )}
    </div>
  );
});
