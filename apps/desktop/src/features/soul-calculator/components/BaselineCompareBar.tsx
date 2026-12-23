/** @file 推荐方案与当前已穿戴/预设基线方案的同口径面板差值对比条。 */
import { memo, useId, useMemo } from 'react';
import { ChoiceMenu } from '@zaiji/ui';
import { useNumberFormat } from '../../../shared/hooks/useNumberFormat';
import type { BaselineLoadoutOption } from '../hooks/baseline-loadout';
import type { LoadoutImprovement } from '../model/loadout-improvement';

/** 基线对比条输入契约。 */
interface BaselineCompareBarProps {
  /** 可选对比基线列表与当前选中基线。 */
  readonly baselineOptions: readonly BaselineLoadoutOption[];
  readonly baselineId: string;
  readonly onBaselineChange: (id: string) => void;
  /** 正式引擎产出的差值对比报告。 */
  readonly comparison: LoadoutImprovement | null;
  /** 当前目标是否为百分比口径。 */
  readonly metricIsPercent: boolean;
}

/** 关键差值展示项。 */
const DIFF_FIELDS = [
  { key: 'attack', label: '攻', percent: false },
  { key: 'speed', label: '速', percent: false },
  { key: 'crit', label: '暴', percent: true },
  { key: 'critDamage', label: '暴伤', percent: true },
] as const;

/** 格式化带正负号的差值文本。 */
function formatSignedDelta(value: number, percent: boolean, format: (n: number) => string): string {
  const scaled = value * (percent ? 100 : 1);
  const sign = scaled > 0 ? '+' : '';
  return `${sign}${format(scaled)}${percent ? '%' : ''}`;
}

/** 展示推荐方案 vs 已穿戴/预设基线的面板差值条。 */
export const BaselineCompareBar = memo(function BaselineCompareBar({
  baselineOptions,
  baselineId,
  onBaselineChange,
  comparison,
  metricIsPercent,
}: BaselineCompareBarProps) {
  const { formatNumber } = useNumberFormat();
  const selectId = useId();
  const options = useMemo(
    () => [
      { value: 'none', label: '不对比' },
      ...baselineOptions.map((item) => ({ value: item.id, label: item.label })),
    ],
    [baselineOptions],
  );

  return (
    <div className="sc-compare-bar">
      <div className="sc-compare-select">
        <label htmlFor={selectId}>对比已穿戴/预设：</label>
        <ChoiceMenu
          id={selectId}
          size="sm"
          ariaLabel="选择对比基线方案"
          value={baselineId || 'none'}
          onChange={onBaselineChange}
          options={options}
        />
      </div>
      {comparison && comparison.panelDelta && (
        <div className="sc-delta-pills" aria-label="与基线方案面板差值">
          {comparison.delta !== null && (
            <span className={comparison.delta >= 0 ? 'sc-delta-pos' : 'sc-delta-neg'}>
              目标 {formatSignedDelta(comparison.delta, metricIsPercent, formatNumber)}
            </span>
          )}
          {DIFF_FIELDS.map(({ key, label, percent }) => {
            const diff = comparison.panelDelta[key];
            if (diff === undefined || Math.abs(diff) < 1e-6) return null;
            return (
              <span key={key} className={diff >= 0 ? 'sc-delta-pos' : 'sc-delta-neg'}>
                {label} {formatSignedDelta(diff, percent, formatNumber)}
              </span>
            );
          })}
          <span>更换 {comparison.changedPieces} 件</span>
        </div>
      )}
    </div>
  );
});
