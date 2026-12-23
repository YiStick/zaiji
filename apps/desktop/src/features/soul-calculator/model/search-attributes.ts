/** @file 单件御魂属性校验、游戏内全部 15 项指标及可选套装增伤评分计算。 */
import type { SoulRecord } from '../../../shared/types/account-types';
import type { PanelBonus, PanelStats } from './panel';
import { emptyBonus } from './panel';
import { computeSetDamageBonus, isDamageBonusMetric } from './set-damage-bonus';
import type { Metric, SearchOptions } from './search-types';
import { singleBonus } from './single-bonus';

/** 属性字段与游戏读取名称的映射。 */
export const keys: Record<keyof PanelBonus, string> = {
  attack: 'attackAdditionVal',
  hp: 'maxHpAdditionVal',
  defense: 'defenseAdditionVal',
  speed: 'speedAdditionVal',
  crit: 'critRateAdditionVal',
  critDamage: 'critPowerAdditionVal',
  effectHit: 'debuffEnhance',
  effectResist: 'debuffResist',
  attackRate: 'attackAdditionRate',
  hpRate: 'maxHpAdditionRate',
  defenseRate: 'defenseAdditionRate',
};

/**
 * 读取单件御魂属性；缺失或非法数据不可参与计算。
 * @param soul 游戏快照中的御魂。
 * @returns 计算所需加成；缺失时返回空。
 */
export function soulBonus(soul: SoulRecord): PanelBonus | null {
  if (!soul.baseAttrs || !soul.randomAttrs) return null;
  /** 缺失首领单件属性不能视为零，否则满暴判断与排序会出错。 */
  const innate = singleBonus(soul);
  if (innate === null) return null;
  /** 合并主、副属性时只读取已知字段。 */
  const bonus = { ...emptyBonus };
  for (const key of Object.keys(keys) as (keyof PanelBonus)[]) {
    const main = soul.baseAttrs[keys[key]] ?? 0;
    const sub = soul.randomAttrs[keys[key]] ?? 0;
    if (
      typeof main !== 'number' ||
      !Number.isFinite(main) ||
      typeof sub !== 'number' ||
      !Number.isFinite(sub)
    )
      return null;
    bonus[key] = main + sub;
  }
  if (innate) bonus[innate.key] += innate.value;
  return bonus;
}

/**
 * 计算指定纯面板指标，百分比面板属性以小数表示（100% 对应 1）。
 * @param panel 合并后的精确面板。
 * @param metric 指标名称。
 * @returns 指标数值。
 */
export function metricValue(panel: PanelStats, metric: Metric): number {
  if (metric === 'damage') return panel.attack * panel.critDamage;
  if (metric === 'hpDamage' || metric === 'healing' || metric === 'shield') {
    return panel.hp * panel.critDamage;
  }
  if (metric === 'defenseDamage') return panel.defense * panel.critDamage;
  if (metric === 'damageExpectation') {
    const critChance = Math.max(0, Math.min(1, panel.crit));
    return panel.attack * (1 + critChance * (panel.critDamage - 1));
  }
  if (metric === 'hitPlusResist') return panel.effectHit + panel.effectResist;
  return panel[metric];
}

/**
 * 按当前计算口径计算完整方案的目标分及生效增伤倍率。
 * 默认按游戏原生纯面板；启用 with-set-bonus 时对伤害类目标乘以四件套/首领增伤倍率。
 * @param panel 最终精确面板。
 * @param pieces 完整六件御魂。
 * @param options 搜索参数。
 * @returns 目标分与实际应用的增伤倍率。
 */
export function objectiveMetricScore(
  panel: PanelStats,
  pieces: readonly SoulRecord[],
  options: Pick<SearchOptions, 'metric' | 'damageBonusMode' | 'damageBonusOptions'>,
): { value: number; damageMultiplier: number } {
  const baseValue = metricValue(panel, options.metric);
  if (options.damageBonusMode !== 'with-set-bonus' || !isDamageBonusMetric(options.metric)) {
    return { value: baseValue, damageMultiplier: 1 };
  }
  const { totalMultiplier } = computeSetDamageBonus(pieces, options.damageBonusOptions);
  return { value: baseValue * totalMultiplier, damageMultiplier: totalMultiplier };
}
