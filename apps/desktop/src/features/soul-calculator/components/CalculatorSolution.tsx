/** @file 弹框列表中的单套已排序配装面板与可展开六件明细，默认展开第一套。 */
import { memo } from 'react';
import { useNumberFormat } from '../../../shared/hooks/useNumberFormat';
import { metrics } from '../model/config';
import type { Metric, SearchResult } from '../model/search-types';
import { CalculatorSoulPiece } from './CalculatorSoulPiece';
import { SolutionOverviewBar } from './SolutionOverviewBar';
import '../styles/calculator-solutions.css';

/** 单套结果及其名次。 */
interface CalculatorSolutionProps {
  /** 未舍入的计算结果。 */
  readonly result: SearchResult;
  /** 当前目标与排序位置。 */
  readonly metric: Metric;
  readonly rank: number;
}

/** 展示可展开单套方案，兼容独立结果列表测试与全屏对比弹框。 */
export const CalculatorSolution = memo(function CalculatorSolution({
  result,
  metric,
  rank,
}: CalculatorSolutionProps) {
  const { formatNumber } = useNumberFormat();
  const definition = metrics.find((item) => item.key === metric);
  const factor = definition?.percent ? 100 : 1;
  const score = `${formatNumber(result.value * factor)}${definition?.percent ? '%' : ''}`;

  return (
    <details className="soul-solution" open={rank === 1}>
      <summary>
        <strong>第 {rank} 套</strong>
        <span className="sc-num">
          {definition?.name ?? '目标值'} <b>{score}</b>
        </span>
        <span className="soul-solution-toggle">
          查看六件明细 <span aria-hidden="true">⌄</span>
        </span>
      </summary>
      <SolutionOverviewBar result={result} metric={metric} ariaLabel={`第 ${rank} 套面板`} />
      <div className="sc-piece-grid">
        {result.pieces.map((soul, index) => (
          <CalculatorSoulPiece key={String(soul.uid ?? index)} soul={soul} position={index + 1} />
        ))}
      </div>
    </details>
  );
});
