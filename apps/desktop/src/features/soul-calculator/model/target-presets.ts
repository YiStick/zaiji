/** @file 切换计算目标时联动主属性建议，完整覆盖游戏内 15 项指标。 */
import type { Metric } from './search-types';

/** 暴击乘积类组合指标，六号位均推荐暴击或暴击伤害。 */
const critProductMetrics = new Set<Metric>([
  'damage',
  'hpDamage',
  'defenseDamage',
  'healing',
  'shield',
  'damageExpectation',
]);

/**
 * 根据计算目标返回建议的二、四、六号位主属性，玩家可关闭联动后自行配置。
 * @param metric 计算目标。
 * @returns 新数组组成的主属性要求。
 */
export function recommendedMainAttrs(metric: Metric): Record<number, string[]> {
  const rates: Partial<Record<Metric, string>> = {
    damage: 'attackAdditionRate',
    damageExpectation: 'attackAdditionRate',
    hpDamage: 'maxHpAdditionRate',
    healing: 'maxHpAdditionRate',
    shield: 'maxHpAdditionRate',
    defenseDamage: 'defenseAdditionRate',
    attack: 'attackAdditionRate',
    hp: 'maxHpAdditionRate',
    defense: 'defenseAdditionRate',
  };
  const rate = rates[metric];
  if (rate) {
    return {
      2: [rate],
      4: [rate],
      6: critProductMetrics.has(metric) ? ['critRateAdditionVal', 'critPowerAdditionVal'] : [rate],
    };
  }
  if (metric === 'speed') return { 2: ['speedAdditionVal'] };
  if (metric === 'crit') return { 6: ['critRateAdditionVal'] };
  if (metric === 'critDamage') return { 6: ['critPowerAdditionVal'] };
  if (metric === 'effectHit') return { 4: ['debuffEnhance'] };
  if (metric === 'effectResist') return { 4: ['debuffResist'] };
  if (metric === 'hitPlusResist') return { 4: ['debuffEnhance', 'debuffResist'] };
  return {};
}
