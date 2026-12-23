/** @file 2D Pareto 无损剪枝与带属性下限约束（总命中/总抵抗/满暴）的一速求解器。 */
import { EMPTY_SUIT_ID_SET, suitIdsByDirection } from '../../../shared/catalog/soul-suit-index';
import type { AnalyzableSoul, SoulBuckets } from './soul-buckets';

/** 需要额外核算两件套加成的约束目标类型。 */
type SpeedConstraintAttr = 'hit' | 'resist' | 'crit';

/** 三类约束各自享有 +15% 两件套加成的套装编号集合（复用共享索引，零重复构建）。 */
const BONUS_SUITS_BY_ATTR: Readonly<Record<SpeedConstraintAttr, ReadonlySet<string>>> = {
  hit: suitIdsByDirection.get('命中套') ?? EMPTY_SUIT_ID_SET,
  resist: suitIdsByDirection.get('抵抗套') ?? EMPTY_SUIT_ID_SET,
  crit: suitIdsByDirection.get('暴击套') ?? EMPTY_SUIT_ID_SET,
};

/** 读取单件御魂对指定约束属性的贡献值。@param item 御魂条目。@param attr 约束类型。@returns 属性小数。 */
function statValueOf(item: AnalyzableSoul, attr: SpeedConstraintAttr): number {
  if (attr === 'hit') return item.hitTotal;
  if (attr === 'resist') return item.resistTotal;
  return item.critTotal;
}

/** 核算 6 件御魂因两件套/六件套触发的约束属性总加成。@param chosen 6 件组合。@param attr 约束类型。@returns 套装加成小数。 */
function computeSetStatBonus(chosen: readonly AnalyzableSoul[], attr: SpeedConstraintAttr): number {
  const bonusSuits = BONUS_SUITS_BY_ATTR[attr];
  const counts = new Map<string, number>();
  for (const item of chosen) {
    if (!bonusSuits.has(item.suitId)) continue;
    counts.set(item.suitId, (counts.get(item.suitId) ?? 0) + 1);
  }
  let bonus = 0;
  for (const count of counts.values()) {
    if (count >= 6) bonus += 0.3;
    else if (count >= 2) bonus += 0.15;
  }
  return bonus;
}

/** 对候选列表按 `(speedTotal, stat)` 做无损 2D Pareto 前沿剪枝。@param items 候选。@param attr 约束属性。@returns 非支配前沿。 */
function paretoFrontier2D(
  items: readonly AnalyzableSoul[],
  attr: SpeedConstraintAttr,
): AnalyzableSoul[] {
  if (items.length <= 1) return [...items];
  const sorted = [...items].sort((left, right) => {
    if (right.speedTotal !== left.speedTotal) return right.speedTotal - left.speedTotal;
    return statValueOf(right, attr) - statValueOf(left, attr);
  });
  const frontier: AnalyzableSoul[] = [];
  let maxStat = -Infinity;
  for (const item of sorted) {
    const stat = statValueOf(item, attr);
    if (stat > maxStat + 1e-12) {
      frontier.push(item);
      maxStat = stat;
    }
  }
  return frontier;
}

/**
 * 使用 2D Pareto 前沿 + 分支定界求解带属性下限约束的一速（支持散件或指定四件套，精确计入两件套加成）。
 * @param buckets 预分桶数据。
 * @param suitId 目标四件套编号；为 null 时表示散件不限套装。
 * @param attr 约束属性类型（hit / resist / crit）。
 * @param minTotal 要求达到的属性下限（小数，如 1.50 或 1.00）。
 * @param baseStat 式神基础属性（默认 0，满暴传 0.10）。
 * @returns 最优 6 件、御魂总速度及实际属性合计，无解返回 null。
 */
export function solveConstrainedSpeed(
  buckets: SoulBuckets,
  suitId: string | null,
  attr: SpeedConstraintAttr,
  minTotal: number,
  baseStat = 0,
): { pieces: readonly AnalyzableSoul[]; soulSpeed: number; statTotal: number } | null {
  const bonusSuits = BONUS_SUITS_BY_ATTR[attr];
  const slotCandidates: AnalyzableSoul[][] = [];
  for (let slot = 0; slot < 6; slot++) {
    const bySpecialSuit = new Map<string, AnalyzableSoul[]>();
    const normalOthers: AnalyzableSoul[] = [];
    for (const item of buckets.bySlot[slot]) {
      if (item.suitId === suitId || bonusSuits.has(item.suitId)) {
        const list = bySpecialSuit.get(item.suitId);
        if (list) list.push(item);
        else bySpecialSuit.set(item.suitId, [item]);
      } else {
        normalOthers.push(item);
      }
    }
    const merged: AnalyzableSoul[] = [...paretoFrontier2D(normalOthers, attr)];
    for (const group of bySpecialSuit.values()) merged.push(...paretoFrontier2D(group, attr));
    if (merged.length === 0) return null;
    merged.sort((left, right) => right.speedTotal - left.speedTotal);
    slotCandidates.push(merged);
  }

  const order = [0, 1, 2, 3, 4, 5].sort(
    (left, right) => slotCandidates[left].length - slotCandidates[right].length,
  );
  const orderedSlots = order.map((slot) => slotCandidates[slot]);
  const suffixMaxSpeed = Array<number>(7).fill(0);
  const suffixMaxStat = Array<number>(7).fill(0);
  const suffixSuitAvail = Array<number>(7).fill(0);
  for (let idx = 5; idx >= 0; idx--) {
    let maxSpd = 0;
    let maxSt = 0;
    let hasSuit = false;
    for (const item of orderedSlots[idx]) {
      if (item.speedTotal > maxSpd) maxSpd = item.speedTotal;
      const st = statValueOf(item, attr);
      if (st > maxSt) maxSt = st;
      if (suitId !== null && item.suitId === suitId) hasSuit = true;
    }
    suffixMaxSpeed[idx] = suffixMaxSpeed[idx + 1] + maxSpd;
    suffixMaxStat[idx] = suffixMaxStat[idx + 1] + maxSt;
    suffixSuitAvail[idx] = suffixSuitAvail[idx + 1] + (hasSuit ? 1 : 0);
  }

  const maxSetBonus = suitId === null ? 0.45 : 0.3;
  let bestSpeed = -Infinity;
  let bestStat = 0;
  let bestPieces: AnalyzableSoul[] | null = null;
  let visited = 0;
  const chosen: AnalyzableSoul[] = [];

  function dfs(idx: number, speedSum: number, statSum: number, suitCount: number): void {
    if (visited >= 250000) return;
    visited += 1;
    if (suitId !== null && suitCount + suffixSuitAvail[idx] < 4) return;
    if (speedSum + suffixMaxSpeed[idx] <= bestSpeed + 1e-12) return;
    if (baseStat + statSum + suffixMaxStat[idx] + maxSetBonus < minTotal - 1e-9) return;
    if (idx === 6) {
      const totalStat = baseStat + statSum + computeSetStatBonus(chosen, attr);
      if (totalStat + 1e-9 < minTotal) return;
      if (speedSum > bestSpeed) {
        bestSpeed = speedSum;
        bestStat = totalStat;
        bestPieces = [...chosen].sort((left, right) => left.position - right.position);
      }
      return;
    }
    const needTargetOnly = suitId !== null && 4 - suitCount === 6 - idx;
    for (const item of orderedSlots[idx]) {
      if (needTargetOnly && item.suitId !== suitId) continue;
      chosen.push(item);
      dfs(
        idx + 1,
        speedSum + item.speedTotal,
        statSum + statValueOf(item, attr),
        suitCount + (suitId !== null && item.suitId === suitId ? 1 : 0),
      );
      chosen.pop();
    }
  }

  dfs(0, 0, 0, 0);
  return bestPieces ? { pieces: bestPieces, soulSpeed: bestSpeed, statTotal: bestStat } : null;
}
