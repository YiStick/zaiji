/** @file 按限制和目标优先尝试候选，不删除任何御魂。 */
import type { SoulRecord } from '../../../shared/types/account-types';
import type { PanelBonus } from './panel';
import { calculatePanel } from './panel';
import type { SearchOptions } from './search';
import { metricValue } from './search-attributes';
import { setBonus } from './set-bonus';

/** 带已解析属性的单件候选。 */
export interface OrderedSoul {
  /** 御魂原始记录及已读取的属性增量。 */
  soul: SoulRecord;
  bonus: PanelBonus;
}

/**
 * 将更可能满足属性下限和目标的候选排在前面，排序不会排除任何候选。
 * @param slots 各号位候选，函数会原地排序。
 * @param options 当前面板、属性限制、目标及套装条件。
 * @returns 无返回值。
 */
export function orderSouls(slots: OrderedSoul[][], options: SearchOptions): void {
  /** 已要求至少两件的普通套装必定生效，排序时先算入。 */
  const guaranteed = { ...options.extra };
  for (const set of options.sets) {
    const bonus = setBonus(set.id);
    if (bonus && set.count >= 2) guaranteed[bonus.key] += bonus.value * (set.count >= 6 ? 2 : 1);
  }
  /** 不穿候选御魂时的基础面板，用来估算每件带来的收益。 */
  const baseline = calculatePanel(options.base, guaranteed);
  /** 本次指定的套装编号。 */
  const requiredSets = new Set(options.sets.map((set) => set.id));
  for (const slot of slots) {
    /** 预计算评分，避免排序过程中反复计算面板。 */
    const scores = new Map<OrderedSoul, number>();
    for (const item of slot) {
      const bonus = { ...guaranteed };
      for (const key of Object.keys(bonus) as (keyof PanelBonus)[]) bonus[key] += item.bonus[key];
      const panel = calculatePanel(options.base, bonus);
      let score = 0;
      for (const rule of options.constraints) {
        const initial = metricValue(baseline, rule.metric);
        const gain = metricValue(panel, rule.metric) - initial;
        if (rule.min != null && rule.min > initial)
          score += Math.min(gain, (rule.min - initial) / 6) / (rule.min - initial);
        else if (rule.max != null) score -= (10 * gain) / Math.max(1, Math.abs(rule.max - initial));
      }
      const initial = metricValue(baseline, options.metric);
      score += (metricValue(panel, options.metric) - initial) / Math.max(1, Math.abs(initial));
      if (requiredSets.has(String(item.soul.suitId))) score += 1;
      scores.set(item, Number.isFinite(score) ? score : 0);
    }
    slot.sort((left, right) => scores.get(right)! - scores.get(left)!);
  }
}
