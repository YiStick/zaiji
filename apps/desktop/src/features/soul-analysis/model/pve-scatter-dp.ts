/** @file 1D 无约束散件与防御 2+2+2 的 64 状态 0-1 背包精确 DP 求解器。 */
import { setBonus } from '../../soul-calculator/hero-panels';
import type { PanelBonus } from '../../soul-calculator/hero-panels';
import type { IndexedSoul, PveSoulIndex } from './pve-bucket';
import { filterSlotCandidates } from './pve-bucket';
import type { TaskProjection } from './pve-prune';
import { projectPrimaryBonus, projectSetEffect } from './pve-prune';
import type { PveMainAttrKey } from './pve-types';

/** 线性求解器的内部返回结构。 */
export interface LinearSolveMatch {
  /** 选中的六颗索引御魂，无解时为空数组。 */
  items: IndexedSoul[];
  /** 实际评估的状态或组合次数。 */
  visited: number;
}

/** 固定 6 槽位中选取 2 个位置的全部 15 组位置对（1 至 6 号位）。 */
export const sixSlotPairs: readonly (readonly [number, number])[] = [
  [1, 2],
  [1, 3],
  [1, 4],
  [1, 5],
  [1, 6],
  [2, 3],
  [2, 4],
  [2, 5],
  [2, 6],
  [3, 4],
  [3, 5],
  [3, 6],
  [4, 5],
  [4, 6],
  [5, 6],
];

/**
 * 在单个位置桶中选取主维度投影值最高的单颗御魂。
 * @param list 已过滤的位置候选列表。
 * @param projection 任务投影规则。
 * @returns 最高分御魂及其投影值；列表为空时返回空。
 */
export function pickBestSingle(
  list: readonly IndexedSoul[],
  projection: TaskProjection,
): { item: IndexedSoul; score: number } | null {
  if (list.length === 0) return null;
  let best = list[0];
  let bestScore = projectPrimaryBonus(best.bonus, projection);
  for (let i = 1; i < list.length; i++) {
    const score = projectPrimaryBonus(list[i].bonus, projection);
    if (score > bestScore) {
      bestScore = score;
      best = list[i];
    }
  }
  return { item: best, score: bestScore };
}

/**
 * 获取当前任务线性指标唯一可能生效的两件套加成键。
 * @param projection 任务投影规则。
 * @returns 对应属性键，如速度等无两件套加成指标返回空。
 */
export function primaryBonusKey(projection: TaskProjection): keyof PanelBonus | null {
  if (projection.metric === 'attack') return 'attackRate';
  if (projection.metric === 'defense') return 'defenseRate';
  if (projection.metric === 'hp') return 'hpRate';
  if (projection.metric === 'critDamage') return 'critDamage';
  if (projection.metric === 'effectHit') return 'effectHit';
  if (projection.metric === 'effectResist') return 'effectResist';
  return null;
}

/**
 * 使用 64 状态位掩码 0-1 背包 DP 精确求解散件 / 2+2+2 防御加成等无套装绑定线性目标。
 * 同时精确覆盖：3 套不同普通两件套（2+2+2）、同套 6 件（2 倍两件加成）与任意散件混搭。
 * @param index 预构建御魂索引。
 * @param projection 1D 线性任务投影。
 * @param mainAttrs 按位置限制的主属性规则。
 * @param validInnateOnly 是否仅限有效固有首领。
 * @returns 全局精确最优的 6 颗御魂与状态计数。
 */
export function solveScatterLinearDp(
  index: PveSoulIndex,
  projection: TaskProjection,
  mainAttrs: Readonly<Partial<Record<number, readonly PveMainAttrKey[]>>> | undefined,
  validInnateOnly: boolean,
): LinearSolveMatch {
  const globalBest: ({ item: IndexedSoul; score: number } | null)[] = [null];
  for (let pos = 1; pos <= 6; pos++) {
    const filtered = filterSlotCandidates(
      index.byPosition[pos],
      mainAttrs?.[pos],
      validInnateOnly,
      projection.metric,
      false,
    );
    const best = pickBestSingle(filtered, projection);
    if (!best) return { items: [], visited: pos };
    globalBest.push(best);
  }

  const bonusKey = primaryBonusKey(projection);
  const bonusSuits = bonusKey ? (index.suitsByBonusKey.get(bonusKey) ?? []) : [];
  if (!bonusKey || bonusSuits.length === 0) {
    return { items: globalBest.slice(1).map((entry) => entry!.item), visited: 6 };
  }

  const dp = new Float64Array(64).fill(Number.NEGATIVE_INFINITY);
  const picks: (IndexedSoul[] | null)[] = Array.from({ length: 64 }, () => null);
  dp[0] = 0;
  picks[0] = [];
  let visited = 6;

  for (const suitId of bonusSuits) {
    const suitSlots = index.bySuitAndPos.get(suitId);
    const effect = setBonus(suitId);
    if (!suitSlots || !effect) continue;
    const setDelta = projectSetEffect(effect.key, effect.value, projection).primary;
    const suitBest: ({ item: IndexedSoul; score: number } | null)[] = [null];
    for (let pos = 1; pos <= 6; pos++) {
      const filtered = filterSlotCandidates(
        suitSlots[pos],
        mainAttrs?.[pos],
        validInnateOnly,
        projection.metric,
        false,
      );
      suitBest.push(pickBestSingle(filtered, projection));
    }

    const nextDp = Float64Array.from(dp);
    const nextPicks = picks.slice();
    for (let mask = 0; mask < 64; mask++) {
      if (!Number.isFinite(dp[mask])) continue;
      for (const [p1, p2] of sixSlotPairs) {
        const pairBit = (1 << (p1 - 1)) | (1 << (p2 - 1));
        if ((mask & pairBit) !== 0) continue;
        const b1 = suitBest[p1];
        const b2 = suitBest[p2];
        if (!b1 || !b2) continue;
        visited += 1;
        const candScore = dp[mask] + b1.score + b2.score + setDelta;
        const nextMask = mask | pairBit;
        if (candScore > nextDp[nextMask]) {
          nextDp[nextMask] = candScore;
          nextPicks[nextMask] = [...(picks[mask] ?? []), b1.item, b2.item];
        }
      }
    }

    if (suitBest.slice(1).every((entry) => entry !== null)) {
      let sixScore = setDelta * 2;
      const sixItems: IndexedSoul[] = [];
      for (let pos = 1; pos <= 6; pos++) {
        sixScore += suitBest[pos]!.score;
        sixItems.push(suitBest[pos]!.item);
      }
      visited += 1;
      if (sixScore > nextDp[63]) {
        nextDp[63] = sixScore;
        nextPicks[63] = sixItems;
      }
    }

    dp.set(nextDp);
    for (let i = 0; i < 64; i++) picks[i] = nextPicks[i];
  }

  let bestTotal = Number.NEGATIVE_INFINITY;
  let bestItems: IndexedSoul[] = [];
  for (let mask = 0; mask < 64; mask++) {
    if (!Number.isFinite(dp[mask]) || !picks[mask]) continue;
    let total = dp[mask];
    const filled = [...picks[mask]!];
    for (let pos = 1; pos <= 6; pos++) {
      if ((mask & (1 << (pos - 1))) === 0) {
        total += globalBest[pos]!.score;
        filled.push(globalBest[pos]!.item);
      }
    }
    if (total > bestTotal) {
      bestTotal = total;
      bestItems = filled;
    }
  }
  return { items: bestItems, visited };
}
