/** @file 完整候选的精确约束校验，只容忍机器运算误差，不放宽实际满暴等限制。 */
import type { PanelStats } from './panel';
import { metricValue } from './search-attributes';
import type { Constraint } from './search-types';

/**
 * 按未显示舍入的面板校验上下限，只容忍机器浮点加法误差。
 * @param panel 完整面板。
 * @param constraints 用户硬限制。
 * @returns 是否满足所有限制；不会把实际欠缺的暴击当成满暴。
 */
export function matchesConstraints(panel: PanelStats, constraints: Constraint[]): boolean {
  return constraints.every((rule) => {
    const value = metricValue(panel, rule.metric);
    const epsilon =
      16 *
      Number.EPSILON *
      Math.max(1, Math.abs(value), Math.abs(rule.min ?? 0), Math.abs(rule.max ?? 0));
    return (
      Number.isFinite(value) &&
      (rule.min == null || value + epsilon >= rule.min) &&
      (rule.max == null || value - epsilon <= rule.max)
    );
  });
}
