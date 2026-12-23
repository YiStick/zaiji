/** @file 实现无损 1D/2D/3D/4D Pareto 支配剪枝与散件两件超级槽压缩，用于大库存精确求解。 */
import type { PanelBonus } from '../../soul-calculator/hero-panels';
import type { IndexedSoul } from './pve-bucket';
import type { TaskProjection } from './pve-projection';
import { projectPrimaryBonus, projectSetEffect } from './pve-projection';

export type { TaskProjection } from './pve-projection';
export { createTaskProjection, projectPrimaryBonus, projectSetEffect } from './pve-projection';

/** 参与分支定界搜索的压缩候选向量（可代表单颗御魂或两件散件组合）。 */
export interface SearchCandidate {
  /** 对应的 1 颗或 2 颗原始索引御魂。 */
  items: readonly IndexedSoul[];
  /** 主属性等效增量（攻击/防御/生命线性增量，或直接为爆伤/速度/命中/抵抗）。 */
  primary: number;
  /** 暴击伤害增量（仅乘积指标使用，非乘积指标为 0）。 */
  critDamage: number;
  /** 暴击率增量（仅满暴约束使用，否则为 0）。 */
  crit: number;
  /** 速度增量（仅限速约束使用，否则为 0）。 */
  speed: number;
  /** 用于启发式预排序的综合参考分。 */
  sortScore: number;
}

/** 计算候选的启发式排序分，使高价值御魂先被探索以尽早抬高定界阈值。 */
function heuristicScore(
  primary: number,
  critDamage: number,
  crit: number,
  speed: number,
  projection: TaskProjection,
): number {
  let primaryScale = 1;
  if (projection.metric === 'attackCritDamage') primaryScale = Math.max(1, projection.base.attack);
  else if (projection.metric === 'defenseCritDamage') {
    primaryScale = Math.max(1, projection.base.defense);
  } else if (projection.metric === 'hpCritDamage') primaryScale = Math.max(1, projection.base.hp);
  return (
    primary / primaryScale +
    (projection.isProduct ? critDamage / 1.5 : 0) +
    (projection.needCrit ? crit * 2.2 : 0) +
    (projection.needSpeed ? speed * 0.015 : 0)
  );
}

/** 将单颗索引御魂投影为搜索候选。 */
export function toSearchCandidate(item: IndexedSoul, projection: TaskProjection): SearchCandidate {
  const primary = projectPrimaryBonus(item.bonus, projection);
  const critDamage = projection.isProduct ? item.bonus.critDamage : 0;
  const crit = projection.needCrit ? item.bonus.crit : 0;
  const speed = projection.needSpeed ? item.bonus.speed : 0;
  return {
    items: [item],
    primary,
    critDamage,
    crit,
    speed,
    sortScore: heuristicScore(primary, critDamage, crit, speed, projection),
  };
}

/** 无损 Pareto 支配剪枝：1D/2D 走 O(N) 标量快路径，3D/4D 走 skyline 支配前沿。 */
export function paretoPruneCandidates(
  candidates: readonly SearchCandidate[],
  projection: TaskProjection,
): SearchCandidate[] {
  if (candidates.length <= 1) return [...candidates];
  const sorted = [...candidates].sort((a, b) => {
    if (b.primary !== a.primary) return b.primary - a.primary;
    if (b.critDamage !== a.critDamage) return b.critDamage - a.critDamage;
    if (b.crit !== a.crit) return b.crit - a.crit;
    return b.speed - a.speed;
  });

  if (!projection.isProduct && !projection.needCrit && !projection.needSpeed) {
    return [sorted[0]];
  }

  /** 2D 场景已按 primary 降序排列，只需维护第二维标量最大值即可在 O(N) 内精确剪枝。 */
  const dimCount =
    1 +
    (projection.isProduct ? 1 : 0) +
    (projection.needCrit ? 1 : 0) +
    (projection.needSpeed ? 1 : 0);
  if (dimCount === 2) {
    const frontier: SearchCandidate[] = [];
    let maxSecond = Number.NEGATIVE_INFINITY;
    for (let i = 0; i < sorted.length; i++) {
      const cand = sorted[i];
      const second = projection.isProduct
        ? cand.critDamage
        : projection.needCrit
          ? cand.crit
          : cand.speed;
      if (second > maxSecond) {
        frontier.push(cand);
        maxSecond = second;
      }
    }
    return frontier.sort((a, b) => b.sortScore - a.sortScore);
  }

  const skyline: SearchCandidate[] = [];
  for (const cand of sorted) {
    let dominated = false;
    for (let i = 0; i < skyline.length; i++) {
      const best = skyline[i];
      if (
        best.primary >= cand.primary &&
        best.critDamage >= cand.critDamage &&
        best.crit >= cand.crit &&
        best.speed >= cand.speed
      ) {
        dominated = true;
        break;
      }
    }
    if (!dominated) skyline.push(cand);
  }
  return skyline.sort((a, b) => b.sortScore - a.sortScore);
}

/** 合并两颗不同位置御魂为一个虚拟两件超级候选（含触发的同名普通两件套/六件套加成）。 */
export function combinePairCandidate(
  first: SearchCandidate,
  second: SearchCandidate,
  extraBonusKey: keyof PanelBonus | null,
  extraBonusValue: number,
  projection: TaskProjection,
): SearchCandidate {
  const extra = projectSetEffect(extraBonusKey, extraBonusValue, projection);
  const primary = first.primary + second.primary + extra.primary;
  const critDamage = first.critDamage + second.critDamage + extra.critDamage;
  const crit = first.crit + second.crit + extra.crit;
  const speed = first.speed + second.speed + extra.speed;
  return {
    items: [first.items[0], second.items[0]],
    primary,
    critDamage,
    crit,
    speed,
    sortScore: heuristicScore(primary, critDamage, crit, speed, projection),
  };
}
