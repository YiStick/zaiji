/** @file 御魂搜索上下界剪枝的零分配标量校验、面板累加与单侧极值计算辅助模块。 */
import type { PanelBonus, PanelStats } from './panel';
import type { Metric } from './search-types';

/** 检查某件御魂是否属于当前仍缺件的具体套装之一。 */
export function isNeededSet(
  suitId: string,
  reqSets: readonly { id: string }[],
  deficits: Int32Array,
): boolean {
  for (let s = 0; s < reqSets.length; s++) {
    if (deficits[s] > 0 && reqSets[s].id === suitId) return true;
  }
  return false;
}

/** 零分配检查面板所有字段均为非负有限数。@param p 面板。@returns 是否全部合法。 */
export function isNonNegativePanel(p: PanelStats): boolean {
  return (
    Number.isFinite(p.attack) &&
    p.attack >= 0 &&
    Number.isFinite(p.hp) &&
    p.hp >= 0 &&
    Number.isFinite(p.defense) &&
    p.defense >= 0 &&
    Number.isFinite(p.speed) &&
    p.speed >= 0 &&
    Number.isFinite(p.crit) &&
    p.crit >= 0 &&
    Number.isFinite(p.critDamage) &&
    p.critDamage >= 0 &&
    Number.isFinite(p.effectHit) &&
    p.effectHit >= 0 &&
    Number.isFinite(p.effectResist) &&
    p.effectResist >= 0
  );
}

/** 零分配检查属性加成对象所有字段均为非负有限数。@param b 加成。@returns 是否全部合法。 */
export function isNonNegativeBonus(b: PanelBonus): boolean {
  return (
    Number.isFinite(b.attack) &&
    b.attack >= 0 &&
    Number.isFinite(b.hp) &&
    b.hp >= 0 &&
    Number.isFinite(b.defense) &&
    b.defense >= 0 &&
    Number.isFinite(b.speed) &&
    b.speed >= 0 &&
    Number.isFinite(b.crit) &&
    b.crit >= 0 &&
    Number.isFinite(b.critDamage) &&
    b.critDamage >= 0 &&
    Number.isFinite(b.effectHit) &&
    b.effectHit >= 0 &&
    Number.isFinite(b.effectResist) &&
    b.effectResist >= 0 &&
    Number.isFinite(b.attackRate) &&
    b.attackRate >= 0 &&
    Number.isFinite(b.hpRate) &&
    b.hpRate >= 0 &&
    Number.isFinite(b.defenseRate) &&
    b.defenseRate >= 0
  );
}

/** 将当前层加成与单件御魂增量按原浮点加法顺序写入下一层复用缓冲。 */
export function addBonusInto(out: PanelBonus, prev: PanelBonus, item: PanelBonus): void {
  out.attack = prev.attack + item.attack;
  out.hp = prev.hp + item.hp;
  out.defense = prev.defense + item.defense;
  out.speed = prev.speed + item.speed;
  out.crit = prev.crit + item.crit;
  out.critDamage = prev.critDamage + item.critDamage;
  out.effectHit = prev.effectHit + item.effectHit;
  out.effectResist = prev.effectResist + item.effectResist;
  out.attackRate = prev.attackRate + item.attackRate;
  out.hpRate = prev.hpRate + item.hpRate;
  out.defenseRate = prev.defenseRate + item.defenseRate;
}

/** 将基础面板与当前/剩余增量直接写入目标 PanelStats，零对象分配。 */
export function fillPanelSum(
  out: PanelStats,
  base: PanelStats,
  cur: PanelBonus,
  rem: PanelBonus,
): void {
  out.attack = base.attack * (1 + cur.attackRate + rem.attackRate) + cur.attack + rem.attack;
  out.hp = base.hp * (1 + cur.hpRate + rem.hpRate) + cur.hp + rem.hp;
  out.defense = base.defense * (1 + cur.defenseRate + rem.defenseRate) + cur.defense + rem.defense;
  out.speed = base.speed + cur.speed + rem.speed;
  out.crit = base.crit + cur.crit + rem.crit;
  out.critDamage = base.critDamage + cur.critDamage + rem.critDamage;
  out.effectHit = base.effectHit + cur.effectHit + rem.effectHit;
  out.effectResist = base.effectResist + cur.effectResist + rem.effectResist;
}

/** 仅计算非负面板下某指标的保守下界，零元组分配供剪枝热循环使用。 */
export function metricMinBound(low: PanelStats, high: PanelStats, metric: Metric): number {
  if (metric === 'damage') return low.attack * low.critDamage;
  if (metric === 'hpDamage' || metric === 'healing' || metric === 'shield') {
    return low.hp * low.critDamage;
  }
  if (metric === 'defenseDamage') return low.defense * low.critDamage;
  if (metric === 'damageExpectation') {
    const pLow = low.crit < 0 ? 0 : low.crit > 1 ? 1 : low.crit;
    const pHigh = high.crit < 0 ? 0 : high.crit > 1 ? 1 : high.crit;
    const f1 = 1 + pLow * (low.critDamage - 1);
    const f2 = 1 + pLow * (high.critDamage - 1);
    const f3 = 1 + pHigh * (low.critDamage - 1);
    const f4 = 1 + pHigh * (high.critDamage - 1);
    let fMin = f1 < f2 ? f1 : f2;
    if (f3 < fMin) fMin = f3;
    if (f4 < fMin) fMin = f4;
    return fMin >= 0 ? low.attack * fMin : high.attack * fMin;
  }
  if (metric === 'hitPlusResist') return low.effectHit + low.effectResist;
  return low[metric];
}

/** 仅计算非负面板下某指标的保守上界，零元组分配供剪枝热循环使用。 */
export function metricMaxBound(low: PanelStats, high: PanelStats, metric: Metric): number {
  if (metric === 'damage') return high.attack * high.critDamage;
  if (metric === 'hpDamage' || metric === 'healing' || metric === 'shield') {
    return high.hp * high.critDamage;
  }
  if (metric === 'defenseDamage') return high.defense * high.critDamage;
  if (metric === 'damageExpectation') {
    const pLow = low.crit < 0 ? 0 : low.crit > 1 ? 1 : low.crit;
    const pHigh = high.crit < 0 ? 0 : high.crit > 1 ? 1 : high.crit;
    const f1 = 1 + pLow * (low.critDamage - 1);
    const f2 = 1 + pLow * (high.critDamage - 1);
    const f3 = 1 + pHigh * (low.critDamage - 1);
    const f4 = 1 + pHigh * (high.critDamage - 1);
    let fMax = f1 > f2 ? f1 : f2;
    if (f3 > fMax) fMax = f3;
    if (f4 > fMax) fMax = f4;
    return fMax >= 0 ? high.attack * fMax : low.attack * fMax;
  }
  if (metric === 'hitPlusResist') return high.effectHit + high.effectResist;
  return high[metric];
}
