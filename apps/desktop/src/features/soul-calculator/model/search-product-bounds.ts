/** @file 用乘积的线性上界联合属性限制剪枝，避免分别取最高属性和最高暴伤造成组合爆炸。 */
import type { PanelBonus, PanelStats } from './panel';
import { calculatePanel, emptyBonus } from './panel';
import type { BonusRange } from './search-bounds';
import { isNonNegativeBonus, isNonNegativePanel, suffixRanges } from './search-bounds';
import type { OrderedSoul } from './search-order';
import type { Metric, SearchOptions } from './search-types';

/** 单条安全线性上界，乘积由正比例的攻击/生命/防御与暴伤之和控制。 */
interface ProductBound {
  ratio: number;
  key: keyof PanelStats;
  weight: number;
  edge: number;
  suffix: number[];
  threshold: number;
}

/** 转换单件加成为某个面板字段的增量。 */
function gain(bonus: PanelBonus, key: keyof PanelStats, base: PanelStats): number {
  if (key === 'attack') return bonus.attack + base.attack * bonus.attackRate;
  if (key === 'hp') return bonus.hp + base.hp * bonus.hpRate;
  if (key === 'defense') return bonus.defense + base.defense * bonus.defenseRate;
  return bonus[key];
}

/** 判断某指标是否为支持乘积上界剪枝的暴伤乘积类目标。 */
function productBaseKey(metric: Metric): 'attack' | 'hp' | 'defense' | null {
  if (metric === 'damage' || metric === 'damageExpectation') return 'attack';
  if (metric === 'hpDamage' || metric === 'healing' || metric === 'shield') return 'hp';
  if (metric === 'defenseDamage') return 'defense';
  return null;
}

/** 组合指标不在单属性线性约束模型中展开。 */
function isLinearPanelKey(metric: Metric): metric is keyof PanelStats {
  return (
    metric === 'attack' ||
    metric === 'hp' ||
    metric === 'defense' ||
    metric === 'speed' ||
    metric === 'crit' ||
    metric === 'critDamage' ||
    metric === 'effectHit' ||
    metric === 'effectResist'
  );
}

/** 构造伤害/生命/防御/治疗/护盾/期望的保守上界；可复用已算后缀范围避免重复遍历。 */
export function productUpperBounds(
  slots: OrderedSoul[][],
  options: SearchOptions,
  precomputedRaw?: BonusRange[],
) {
  const key = productBaseKey(options.metric);
  const expectationSafe = options.metric !== 'damageExpectation' || options.base.critDamage >= 1;
  let enabled =
    key !== null &&
    expectationSafe &&
    isNonNegativePanel(options.base) &&
    isNonNegativeBonus(options.extra);
  if (enabled) {
    outer: for (const slot of slots) {
      for (const item of slot) {
        if (!isNonNegativeBonus(item.bonus)) {
          enabled = false;
          break outer;
        }
      }
    }
  }
  const effectiveKey = key ?? 'attack';
  const raw =
    precomputedRaw ??
    suffixRanges(
      slots.map((slot) => slot.map((item) => item.bonus)),
      options.base,
    );
  const baseline = calculatePanel(options.base, options.extra);
  const ratio =
    (baseline[effectiveKey] + (raw[0].low[effectiveKey] + raw[0].high[effectiveKey]) / 2) /
    (baseline.critDamage + (raw[0].low.critDamage + raw[0].high.critDamage) / 2);
  const models: ProductBound[] = [];
  if (enabled && ratio > 0 && Number.isFinite(ratio)) {
    for (const factor of [1, 0.75, 1.5, 0.5, 2]) {
      const slope = ratio * factor;
      const constraints: { key: keyof PanelStats; weight: number; edge: number }[] = [
        { key: 'crit', weight: 0, edge: 0 },
      ];
      for (const rule of options.constraints) {
        if (!isLinearPanelKey(rule.metric)) continue;
        for (const multiplier of [2, 1, 0.5, 4, 8]) {
          if (rule.min != null) {
            constraints.push({ key: rule.metric, weight: slope * multiplier, edge: rule.min });
          }
          if (rule.max != null) {
            constraints.push({ key: rule.metric, weight: -slope * multiplier, edge: rule.max });
          }
        }
      }
      for (const constraint of constraints) {
        const suffix = Array<number>(slots.length + 1).fill(0);
        for (let index = slots.length - 1; index >= 0; index--) {
          let maximum = -Infinity;
          for (const item of slots[index]) {
            const value =
              gain(item.bonus, effectiveKey, options.base) +
              slope * item.bonus.critDamage +
              constraint.weight * gain(item.bonus, constraint.key, options.base);
            if (value > maximum) maximum = value;
          }
          suffix[index] = maximum + suffix[index + 1];
        }
        models.push({ ratio: slope, ...constraint, suffix, threshold: 0 });
      }
    }
  }
  /** 复用缓冲对象，消除热路径每节点面板与 extraSet 堆分配。 */
  let lastEffectiveThreshold: number | null = null;
  const extraSet: PanelBonus = { ...emptyBonus };
  const panel: PanelStats = { ...options.base };
  const base = options.base;

  return (
    index: number,
    total: PanelBonus,
    remaining: BonusRange,
    threshold: number | null,
    multiplierUpper = 1,
  ): boolean => {
    if (!models.length || threshold == null || threshold < 0) return false;
    if (!Number.isFinite(multiplierUpper) || multiplierUpper < 1) return false;
    const effectiveThreshold = threshold / multiplierUpper;
    if (lastEffectiveThreshold !== effectiveThreshold) {
      for (let i = 0; i < models.length; i++) {
        models[i].threshold = 2 * Math.sqrt(models[i].ratio * effectiveThreshold);
      }
      lastEffectiveThreshold = effectiveThreshold;
    }
    panel.attack = base.attack * (1 + total.attackRate) + total.attack;
    panel.hp = base.hp * (1 + total.hpRate) + total.hp;
    panel.defense = base.defense * (1 + total.defenseRate) + total.defense;
    panel.speed = base.speed + total.speed;
    panel.crit = base.crit + total.crit;
    panel.critDamage = base.critDamage + total.critDamage;
    panel.effectHit = base.effectHit + total.effectHit;
    panel.effectResist = base.effectResist + total.effectResist;

    const rHigh = remaining.high;
    const rawHigh = raw[index].high;
    extraSet.attack = rHigh.attack > rawHigh.attack ? rHigh.attack - rawHigh.attack : 0;
    extraSet.hp = rHigh.hp > rawHigh.hp ? rHigh.hp - rawHigh.hp : 0;
    extraSet.defense = rHigh.defense > rawHigh.defense ? rHigh.defense - rawHigh.defense : 0;
    extraSet.speed = rHigh.speed > rawHigh.speed ? rHigh.speed - rawHigh.speed : 0;
    extraSet.crit = rHigh.crit > rawHigh.crit ? rHigh.crit - rawHigh.crit : 0;
    extraSet.critDamage =
      rHigh.critDamage > rawHigh.critDamage ? rHigh.critDamage - rawHigh.critDamage : 0;
    extraSet.effectHit =
      rHigh.effectHit > rawHigh.effectHit ? rHigh.effectHit - rawHigh.effectHit : 0;
    extraSet.effectResist =
      rHigh.effectResist > rawHigh.effectResist ? rHigh.effectResist - rawHigh.effectResist : 0;
    extraSet.attackRate =
      rHigh.attackRate > rawHigh.attackRate ? rHigh.attackRate - rawHigh.attackRate : 0;
    extraSet.hpRate = rHigh.hpRate > rawHigh.hpRate ? rHigh.hpRate - rawHigh.hpRate : 0;
    extraSet.defenseRate =
      rHigh.defenseRate > rawHigh.defenseRate ? rHigh.defenseRate - rawHigh.defenseRate : 0;

    /** 循环不变量外提，避免在 55+ 条模型循环中重复计算。 */
    const basePlusExtra = panel[effectiveKey] + gain(extraSet, effectiveKey, base);
    const cdPlusExtra = panel.critDamage + extraSet.critDamage;

    for (let i = 0; i < models.length; i++) {
      const model = models[i];
      const bound =
        basePlusExtra +
        model.ratio * cdPlusExtra +
        model.suffix[index] +
        (model.weight === 0
          ? 0
          : model.weight *
            (panel[model.key] -
              model.edge +
              (model.weight > 0 ? gain(extraSet, model.key, base) : 0)));
      if (bound + 1e-9 * (1 + Math.abs(bound)) < model.threshold) return true;
    }
    return false;
  };
}
