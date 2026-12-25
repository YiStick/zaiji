/** @file 20 套候选方案阶梯序号切换栏：前 3 名分色序号徽章、最优标记与大字号排序数值。 */
import { memo } from 'react';
import { Button } from '@zaiji/ui';
import { formatResultSortValue, type ResultSortKey } from '../model/result-sort';
import type { SearchResult } from '../model/search-types';

/** 候选方案切换栏属性。 */
interface CandidateRankBarProps {
  /** 已按当前排序方式排好的前 20 套方案。 */
  readonly results: readonly SearchResult[];
  /** 当前选中下标及切换回调。 */
  readonly activeIndex: number;
  readonly onSelectIndex: (index: number) => void;
  /** 当前结果排序键与目标百分比标记。 */
  readonly sortKey: ResultSortKey;
  readonly metricPercent: boolean;
  /** 全局小数位格式化函数。 */
  readonly formatNumber: (value: number) => string;
}

/** 展示 10×2 阶梯序号卡片，去掉冗余 `#` 前缀并放大排序结果字号。 */
export const CandidateRankBar = memo(function CandidateRankBar({
  results,
  activeIndex,
  onSelectIndex,
  sortKey,
  metricPercent,
  formatNumber,
}: CandidateRankBarProps) {
  return (
    <div className="sc-candidate-bar" role="tablist" aria-label="候选方案切换">
      {results.map((entry, index) => {
        const val = formatResultSortValue(entry, sortKey, metricPercent, formatNumber);
        const key =
          entry.pieces.length > 0
            ? entry.pieces.map((p) => String(p.uid ?? p.equipId ?? '')).join('|')
            : `${entry.value}-${entry.panel.speed}-${entry.panel.attack}-${entry.panel.hp}`;
        return (
          <Button
            key={key}
            variant="ghost"
            size="auto"
            role="tab"
            aria-selected={index === activeIndex}
            aria-label={`第 ${index + 1} 套方案 ${val}`}
            data-rank={index < 3 ? String(index + 1) : undefined}
            className={`sc-cand-tab${index === activeIndex ? ' active' : ''}`}
            onClick={() => onSelectIndex(index)}
          >
            <span className="sc-cand-head">
              <span className="sc-cand-rank">{index + 1}</span>
              {index === 0 && <span className="sc-cand-tag">最优</span>}
            </span>
            <span className="sc-cand-val">{val}</span>
          </Button>
        );
      })}
    </div>
  );
});
