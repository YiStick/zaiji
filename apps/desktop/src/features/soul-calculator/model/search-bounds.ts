/** @file 使用剩余御魂的属性范围计算保守上下界，完整覆盖 15 项指标供无损剪枝使用。 */
import type { PanelBonus, PanelStats } from './panel';
import { emptyBonus } from './panel';
import {
  fillPanelSum,
  isNonNegativeBonus,
  isNonNegativePanel,
  metricMaxBound,
  metricMinBound,
} from './search-bounds-math';
import type { Constraint, Metric } from './search-types';

export { isNonNegativeBonus, isNonNegativePanel } from './search-bounds-math';

/** 当前分支所有可能的属性增量范围。 */
export interface BonusRange {
  /** 逐属性独立的下界和上界，不要求同时来自同一件御魂。 */
  low: PanelBonus;
  high: PanelBonus;
}

/** 各属性键按同一顺序用于范围运算。 */
const bonusKeys = Object.keys(emptyBonus) as (keyof PanelBonus)[];

/** 复用面板缓冲对象，单线程非重入计算上下界，消除百万级节点堆分配。 */
const scratchLowPanel: PanelStats = {
  attack: 0,
  hp: 0,
  defense: 0,
  speed: 0,
  crit: 0,
  critDamage: 0,
  effectHit: 0,
  effectResist: 0,
};
const scratchHighPanel: PanelStats = { ...scratchLowPanel };

/** 为每个位置计算属性上下界，再构造后缀总和。 */
export function suffixRanges(slots: PanelBonus[][], base: PanelStats): BonusRange[] {
  const suffix: BonusRange[] = Array.from({ length: slots.length + 1 }, () => ({
    low: { ...emptyBonus },
    high: { ...emptyBonus },
  }));
  for (let index = slots.length - 1; index >= 0; index--) {
    for (const key of bonusKeys) {
      let min = Infinity;
      let max = -Infinity;
      for (const bonus of slots[index]) {
        let value = bonus[key];
        if (key === 'attack' || key === 'hp' || key === 'defense') {
          value += base[key] * bonus[`${key}Rate`];
        }
        if (key === 'attackRate' || key === 'hpRate' || key === 'defenseRate') value = 0;
        if (value < min) min = value;
        if (value > max) max = value;
      }
      suffix[index].low[key] = suffix[index + 1].low[key] + min;
      suffix[index].high[key] = suffix[index + 1].high[key] + max;
    }
  }
  return suffix;
}

/** 标量计算乘积四角最小值与最大值，零数组分配。 */
function productMinMax(
  lowBase: number,
  highBase: number,
  lowFactor: number,
  highFactor: number,
): [number, number] {
  const p1 = lowBase * lowFactor;
  const p2 = lowBase * highFactor;
  const p3 = highBase * lowFactor;
  const p4 = highBase * highFactor;
  let min = p1 < p2 ? p1 : p2;
  if (p3 < min) min = p3;
  if (p4 < min) min = p4;
  let max = p1 > p2 ? p1 : p2;
  if (p3 > max) max = p3;
  if (p4 > max) max = p4;
  return [min, max];
}

/** 计算一个面板或组合指标的保守取值区间（保留原导出接口）。 */
export function metricRange(low: PanelStats, high: PanelStats, metric: Metric): [number, number] {
  if (metric === 'damage') {
    return productMinMax(low.attack, high.attack, low.critDamage, high.critDamage);
  }
  if (metric === 'hpDamage' || metric === 'healing' || metric === 'shield') {
    return productMinMax(low.hp, high.hp, low.critDamage, high.critDamage);
  }
  if (metric === 'defenseDamage') {
    return productMinMax(low.defense, high.defense, low.critDamage, high.critDamage);
  }
  if (metric === 'damageExpectation') {
    const pLow = Math.max(0, Math.min(1, low.crit));
    const pHigh = Math.max(0, Math.min(1, high.crit));
    const f1 = 1 + pLow * (low.critDamage - 1);
    const f2 = 1 + pLow * (high.critDamage - 1);
    const f3 = 1 + pHigh * (low.critDamage - 1);
    const f4 = 1 + pHigh * (high.critDamage - 1);
    return productMinMax(
      low.attack,
      high.attack,
      Math.min(f1, f2, f3, f4),
      Math.max(f1, f2, f3, f4),
    );
  }
  if (metric === 'hitPlusResist') {
    return [low.effectHit + low.effectResist, high.effectHit + high.effectResist];
  }
  return [low[metric], high[metric]];
}

/** 判断剩余位置即使取最有利属性也无法满足限制或超过当前最优（零堆分配热路径）。 */
export function cannotImprove(
  base: PanelStats,
  current: PanelBonus,
  remaining: BonusRange,
  constraints: Constraint[],
  metric: Metric,
  best: number | null,
  multiplierUpper = 1,
): boolean {
  if (
    !Number.isFinite(multiplierUpper) ||
    multiplierUpper < 1 ||
    !isNonNegativePanel(base) ||
    !isNonNegativeBonus(current) ||
    !isNonNegativeBonus(remaining.low) ||
    !isNonNegativeBonus(remaining.high)
  ) {
    return false;
  }
  fillPanelSum(scratchLowPanel, base, current, remaining.low);
  fillPanelSum(scratchHighPanel, base, current, remaining.high);
  for (let i = 0; i < constraints.length; i++) {
    const rule = constraints[i];
    if (rule.min != null) {
      const max = metricMaxBound(scratchLowPanel, scratchHighPanel, rule.metric);
      if (max + 1e-9 * (1 + Math.abs(max)) < rule.min) return true;
    }
    if (rule.max != null) {
      const min = metricMinBound(scratchLowPanel, scratchHighPanel, rule.metric);
      if (min - 1e-9 * (1 + Math.abs(min)) > rule.max) return true;
    }
  }
  if (best == null) return false;
  const max = metricMaxBound(scratchLowPanel, scratchHighPanel, metric) * multiplierUpper;
  return max + 1e-9 * (1 + Math.abs(max)) < best;
}
