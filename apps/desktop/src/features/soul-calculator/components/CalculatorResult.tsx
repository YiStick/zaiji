/** @file 显示按原始目标值排序的前十五套方案列表，以及截断和缺失数据说明。 */
import { memo } from 'react';
import { SectionHeader } from '@zaiji/ui';
import { metrics } from '../model/config';
import { maximumSearchResults } from '../model/search-ranking';
import type { Metric, SearchOutcome } from '../model/search-types';
import { CalculatorSolution } from './CalculatorSolution';

export type { SearchOutcome } from '../model/search-types';

/** 搜索结果与当前排序指标。 */
interface CalculatorResultProps {
  /** 原始精度下的排序结果；支持旧单套结果。 */
  readonly outcome: SearchOutcome;
  /** 用于解释排名和目标值的指标。 */
  readonly metric: Metric;
}

/** 构造标题文案，避免嵌套三元表达式。 */
function resolveResultTitle(count: number, truncated: boolean, incomplete: number): string {
  if (count > 0) return `当前找到的 ${count} 套方案`;
  if (truncated || incomplete > 0) return '暂未找到符合条件的方案';
  return '没有找到符合条件的方案';
}

/** 构造搜索完整性说明。 */
function resolveCompletionDetail(count: number, truncated: boolean, incomplete: number): string {
  let baseText = '搜索已完成；不可能达标或进入当前排名的分支已跳过。';
  if (truncated) {
    baseText =
      count > 0
        ? '达到搜索上限，仍有组合未检查；以下为已找到方案的排名，不保证是全库存最优的前 15 套。'
        : '达到搜索上限，尚未找到符合条件的方案；仍有组合未检查，不能据此判定库存无解。';
  } else if (incomplete > 0) {
    baseText = '仅完成已读取数据的搜索，不能判断全部库存是否有解。';
  }
  if (incomplete > 0) {
    return `${baseText} ${incomplete} 件御魂因属性缺失未参与，结果可能不完整，请重新读取账号。`;
  }
  return baseText;
}

/** 展示实际找到的前十五套方案列表。 */
export const CalculatorResult = memo(function CalculatorResult({
  outcome,
  metric,
}: CalculatorResultProps) {
  const { result, checked, truncated, incomplete } = outcome;
  const results = (outcome.results ?? (result ? [result] : [])).slice(0, maximumSearchResults);
  const metricName = metrics.find((item) => item.key === metric)?.name ?? '目标值';

  return (
    <section className="sc-card soul-calc-result">
      <SectionHeader
        eyebrow="计算结果"
        title={resolveResultTitle(results.length, truncated, incomplete)}
      />
      <p role="status" className="sc-help">
        已检查 {checked.toLocaleString('zh-CN')} 组，按{metricName}从高到低排列，最多展示 15 套。
      </p>
      <p className="sc-help">{resolveCompletionDetail(results.length, truncated, incomplete)}</p>
      <p className="sc-help">
        已覆盖全部 78 种御魂两件套加成及已读取的首领单件固有属性；展开任意方案可核对六件御魂明细。
      </p>
      <div className="soul-solutions">
        {results.map((entry, index) => (
          <CalculatorSolution key={index} result={entry} metric={metric} rank={index + 1} />
        ))}
      </div>
    </section>
  );
});
