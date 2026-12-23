/** @file 1D 纯线性无约束四件套组合的精确解析解，并统一分发至散件 64 状态 DP。 */
import { setBonus } from '../../soul-calculator/hero-panels';
import type { IndexedSoul, PveSoulIndex } from './pve-bucket';
import { filterSlotCandidates } from './pve-bucket';
import type { TaskProjection } from './pve-prune';
import { projectSetEffect } from './pve-prune';
import type { LinearSolveMatch } from './pve-scatter-dp';
import {
  pickBestSingle,
  primaryBonusKey,
  sixSlotPairs,
  solveScatterLinearDp,
} from './pve-scatter-dp';
import type { PveMainAttrKey, PveSetRecipe } from './pve-types';

export type { LinearSolveMatch } from './pve-scatter-dp';
export { sixSlotPairs } from './pve-scatter-dp';

/** 构建指定套装各号位单颗最优御魂表。 */
function buildSuitBestPerPos(
  slots: readonly IndexedSoul[][],
  projection: TaskProjection,
  mainAttrs: Readonly<Partial<Record<number, readonly PveMainAttrKey[]>>> | undefined,
  validInnateOnly: boolean,
): ({ item: IndexedSoul; score: number } | null)[] {
  const result: ({ item: IndexedSoul; score: number } | null)[] = [null];
  for (let pos = 1; pos <= 6; pos++) {
    const filtered = filterSlotCandidates(
      slots[pos],
      mainAttrs?.[pos],
      validInnateOnly,
      projection.metric,
      false,
    );
    result.push(pickBestSingle(filtered, projection));
  }
  return result;
}

/** 固定四件套 + 指定两件套的 15 组位置解析解。 */
function solveFixedFourTwo(
  index: PveSoulIndex,
  fourBest: readonly ({ item: IndexedSoul; score: number } | null)[],
  fourSetDelta: number,
  twoSuitId: string,
  projection: TaskProjection,
  mainAttrs: Readonly<Partial<Record<number, readonly PveMainAttrKey[]>>> | undefined,
  validInnateOnly: boolean,
): LinearSolveMatch {
  const twoSlots = index.bySuitAndPos.get(twoSuitId);
  if (!twoSlots) return { items: [], visited: 6 };
  const twoBest = buildSuitBestPerPos(twoSlots, projection, mainAttrs, validInnateOnly);
  const twoEffect = setBonus(twoSuitId);
  const twoSetDelta = twoEffect
    ? projectSetEffect(twoEffect.key, twoEffect.value, projection).primary
    : 0;

  let visited = 12;
  let bestScore = Number.NEGATIVE_INFINITY;
  let bestItems: IndexedSoul[] = [];
  for (const [p1, p2] of sixSlotPairs) {
    if (!twoBest[p1] || !twoBest[p2]) continue;
    let ok = true;
    let score = fourSetDelta + twoSetDelta + twoBest[p1]!.score + twoBest[p2]!.score;
    const picked: IndexedSoul[] = [twoBest[p1]!.item, twoBest[p2]!.item];
    for (let pos = 1; pos <= 6; pos++) {
      if (pos === p1 || pos === p2) continue;
      if (!fourBest[pos]) {
        ok = false;
        break;
      }
      score += fourBest[pos]!.score;
      picked.push(fourBest[pos]!.item);
    }
    visited += 1;
    if (ok && score > bestScore) {
      bestScore = score;
      bestItems = picked;
    }
  }
  return { items: bestItems, visited };
}

/** 固定四件套 + 任意两件（覆盖散件、同名其他两件套与六件同套）的精确解析解。 */
function solveFourPlusAnyTwo(
  index: PveSoulIndex,
  fourBest: readonly ({ item: IndexedSoul; score: number } | null)[],
  fourSetDelta: number,
  projection: TaskProjection,
  mainAttrs: Readonly<Partial<Record<number, readonly PveMainAttrKey[]>>> | undefined,
  validInnateOnly: boolean,
): LinearSolveMatch {
  const globalBest = buildSuitBestPerPos(index.byPosition, projection, mainAttrs, validInnateOnly);
  const bonusKey = primaryBonusKey(projection);
  const extraSuits = bonusKey ? (index.suitsByBonusKey.get(bonusKey) ?? []) : [];
  const extraSuitBest = extraSuits.map((suitId) => {
    const slots = index.bySuitAndPos.get(suitId);
    const eff = setBonus(suitId);
    const delta = eff ? projectSetEffect(eff.key, eff.value, projection).primary : 0;
    const perPos = slots
      ? buildSuitBestPerPos(slots, projection, mainAttrs, validInnateOnly)
      : [null, null, null, null, null, null, null];
    return { delta, perPos };
  });

  let visited = 12;
  let bestScore = Number.NEGATIVE_INFINITY;
  let bestItems: IndexedSoul[] = [];
  for (const [p1, p2] of sixSlotPairs) {
    let fourSum = fourSetDelta;
    const fourItems: IndexedSoul[] = [];
    let ok = true;
    for (let pos = 1; pos <= 6; pos++) {
      if (pos === p1 || pos === p2) continue;
      if (!fourBest[pos]) {
        ok = false;
        break;
      }
      fourSum += fourBest[pos]!.score;
      fourItems.push(fourBest[pos]!.item);
    }
    if (!ok) continue;

    if (globalBest[p1] && globalBest[p2]) {
      const cand = fourSum + globalBest[p1]!.score + globalBest[p2]!.score;
      visited += 1;
      if (cand > bestScore) {
        bestScore = cand;
        bestItems = [...fourItems, globalBest[p1]!.item, globalBest[p2]!.item];
      }
    }
    for (const extra of extraSuitBest) {
      const a = extra.perPos[p1];
      const b = extra.perPos[p2];
      if (!a || !b) continue;
      const cand = fourSum + a.score + b.score + extra.delta;
      visited += 1;
      if (cand > bestScore) {
        bestScore = cand;
        bestItems = [...fourItems, a.item, b.item];
      }
    }
  }
  return { items: bestItems, visited };
}

/**
 * 统一入口：为 1D 无约束线性目标分发至精确解析解或 64 状态 DP。
 * @param index 预构建御魂索引。
 * @param recipe 套装搭配要求。
 * @param projection 1D 线性投影规则。
 * @param mainAttrs 位置主属性要求。
 * @param validInnateOnly 是否仅限有效固有首领。
 * @returns 精确最优结果。
 */
export function solveLinearPve(
  index: PveSoulIndex,
  recipe: PveSetRecipe,
  projection: TaskProjection,
  mainAttrs: Readonly<Partial<Record<number, readonly PveMainAttrKey[]>>> | undefined,
  validInnateOnly: boolean,
): LinearSolveMatch {
  if (recipe.kind !== 'fourPlusTwo') {
    return solveScatterLinearDp(index, projection, mainAttrs, validInnateOnly);
  }
  const fourSlots = index.bySuitAndPos.get(recipe.fourSuitId);
  if (!fourSlots) return { items: [], visited: 0 };
  const fourBest = buildSuitBestPerPos(fourSlots, projection, mainAttrs, validInnateOnly);
  const fourEffect = setBonus(recipe.fourSuitId);
  const fourSetDelta = fourEffect
    ? projectSetEffect(fourEffect.key, fourEffect.value, projection).primary
    : 0;
  if (recipe.twoSuitId !== null) {
    return solveFixedFourTwo(
      index,
      fourBest,
      fourSetDelta,
      recipe.twoSuitId,
      projection,
      mainAttrs,
      validInnateOnly,
    );
  }
  return solveFourPlusAnyTwo(index, fourBest, fourSetDelta, projection, mainAttrs, validInnateOnly);
}
