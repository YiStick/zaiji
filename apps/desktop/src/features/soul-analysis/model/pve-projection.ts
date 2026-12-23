/** @file PVE 求解维度投影规则与两件套属性投影，供剪枝与线性/分支定界求解器共用。 */
import type { PanelBonus, PanelStats } from '../../soul-calculator/hero-panels';
import type { PveMetric } from './pve-types';

/** 求解维度投影配置，决定 Pareto 支配比较所关心的精确维度。 */
export interface TaskProjection {
  /** 目标指标。 */
  metric: PveMetric;
  /** 式神裸面板，用于将百分比加成线性投影为等效面板增量。 */
  base: PanelStats;
  /** 是否为乘积指标（攻×爆伤、防×爆伤、生×爆伤）。 */
  isProduct: boolean;
  /** 是否关心暴击维度。 */
  needCrit: boolean;
  /** 是否关心速度维度。 */
  needSpeed: boolean;
  /** 参与当前目标与约束的相关两件套属性键集合。 */
  relevantBonusKeys: ReadonlySet<keyof PanelBonus>;
}

/** 构建任务的精确维度投影规则。 */
export function createTaskProjection(
  metric: PveMetric,
  base: PanelStats,
  requireFullCrit: boolean,
  minSpeed: number | null,
): TaskProjection {
  const isProduct =
    metric === 'attackCritDamage' || metric === 'defenseCritDamage' || metric === 'hpCritDamage';
  const keys = new Set<keyof PanelBonus>();
  if (metric === 'attackCritDamage' || metric === 'attack') keys.add('attackRate');
  if (metric === 'defenseCritDamage' || metric === 'defense') keys.add('defenseRate');
  if (metric === 'hpCritDamage' || metric === 'hp') keys.add('hpRate');
  if (isProduct || metric === 'critDamage') keys.add('critDamage');
  if (metric === 'effectHit') keys.add('effectHit');
  if (metric === 'effectResist') keys.add('effectResist');
  if (requireFullCrit) keys.add('crit');
  return {
    metric,
    base,
    isProduct,
    needCrit: requireFullCrit,
    needSpeed: minSpeed !== null && minSpeed > 0,
    relevantBonusKeys: keys,
  };
}

/** 将单个面板加成（御魂或两件套效果）线性投影到当前目标的等效主维度增量。 */
export function projectPrimaryBonus(bonus: PanelBonus, projection: TaskProjection): number {
  const { metric, base } = projection;
  if (metric === 'attackCritDamage' || metric === 'attack') {
    return base.attack * bonus.attackRate + bonus.attack;
  }
  if (metric === 'defenseCritDamage' || metric === 'defense') {
    return base.defense * bonus.defenseRate + bonus.defense;
  }
  if (metric === 'hpCritDamage' || metric === 'hp') {
    return base.hp * bonus.hpRate + bonus.hp;
  }
  if (metric === 'critDamage') return bonus.critDamage;
  if (metric === 'speed') return bonus.speed;
  if (metric === 'effectHit') return bonus.effectHit;
  return bonus.effectResist;
}

/** 将单个两件套加成投影为各搜索维度的增量。 */
export function projectSetEffect(
  key: keyof PanelBonus | null,
  value: number,
  projection: TaskProjection,
): { primary: number; critDamage: number; crit: number; speed: number } {
  const delta = { primary: 0, critDamage: 0, crit: 0, speed: 0 };
  if (!key || value === 0) return delta;
  const { metric, base, isProduct, needCrit } = projection;
  if ((metric === 'attackCritDamage' || metric === 'attack') && key === 'attackRate') {
    delta.primary = base.attack * value;
  } else if ((metric === 'defenseCritDamage' || metric === 'defense') && key === 'defenseRate') {
    delta.primary = base.defense * value;
  } else if ((metric === 'hpCritDamage' || metric === 'hp') && key === 'hpRate') {
    delta.primary = base.hp * value;
  } else if (metric === 'critDamage' && key === 'critDamage') {
    delta.primary = value;
  } else if (metric === 'effectHit' && key === 'effectHit') {
    delta.primary = value;
  } else if (metric === 'effectResist' && key === 'effectResist') {
    delta.primary = value;
  }
  if (isProduct && key === 'critDamage') delta.critDamage = value;
  if (needCrit && key === 'crit') delta.crit = value;
  return delta;
}
