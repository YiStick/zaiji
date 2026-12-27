/** @file 御魂雷达单维线性精确求解器：15种四件布局+两件套匹配解析解与全库散件 64 状态精确 0-1 背包 DP 求解。 */
import { suitNameOf } from '../../../shared/catalog/soul-suit-index';
import type { ParsedRadarSoul, TwoPieceBonus } from './radar-metrics';
import { sumTwoPieceForKey, twoPieceBonusOf } from './radar-metrics';

/**
 * 安全按自有属性查询套装中文名称，阻断 Object.prototype 原型键穿透。
 * @param suitId 御魂套装编号。
 * @returns 官方套装名称；未知或原型键返回空字符串。
 */
function lookupCatalogSuitName(suitId: string): string {
  return suitNameOf(suitId, '');
}

/** 6 个位置任选 2 个作为散件或两件套槽位的全部 15 种组合（0~5 对应 1~6 号位）。 */
export const OFF_PAIRS: ReadonlyArray<readonly [number, number]> = [
  [0, 1],
  [0, 2],
  [0, 3],
  [0, 4],
  [0, 5],
  [1, 2],
  [1, 3],
  [1, 4],
  [1, 5],
  [2, 3],
  [2, 4],
  [2, 5],
  [3, 4],
  [3, 5],
  [4, 5],
];

/** 线性单件求值函数类型。 */
export type LinearScoreFn = (item: ParsedRadarSoul) => number;

/**
 * 从单槽位列表中选出目标值最高的御魂。
 * @param list 当前号位候选御魂数组。
 * @param slotIdx 0~5 槽位下标（3 对应 4 号位）。
 * @param scoreOf 线性单件求值函数。
 * @param slot4Main 可选 4 号位指定主属性键。
 * @returns 该槽位分值最高的御魂；无满足条件项时返回 `null`。
 */
function pickBestInSlot(
  list: readonly ParsedRadarSoul[],
  slotIdx: number,
  scoreOf: LinearScoreFn,
  slot4Main?: string,
): ParsedRadarSoul | null {
  let best: ParsedRadarSoul | null = null;
  let bestVal = Number.NEGATIVE_INFINITY;
  for (const item of list) {
    if (slot4Main && slotIdx === 3 && item.mainAttrKey !== slot4Main) continue;
    const val = scoreOf(item);
    if (val > bestVal) {
      bestVal = val;
      best = item;
    }
  }
  return best;
}

/**
 * 精确解析解：在 15 种四件布局 + 匹配两件套组合中求单套装线性单维最大值。
 * @param suitSlots 目标四件套的 6 槽位候选桶。
 * @param globalSlots 全库 6 槽位候选桶。
 * @param bySuit 按套装分组的 6 槽位普通套装桶。
 * @param scoreOf 线性单件求值函数。
 * @param bonusKey 可选普通两件套加成属性键。
 * @param bonusScale 两件套加成缩放系数。
 * @param slot4Main 可选 4 号位主属性约束。
 * @returns 最优总分及按 1~6 号位升序排列的 6 件御魂；无法成型时返回 `null`。
 */
export function solveLinearForSuit(
  suitSlots: readonly ParsedRadarSoul[][],
  globalSlots: readonly ParsedRadarSoul[][],
  bySuit: ReadonlyMap<string, ParsedRadarSoul[][]>,
  scoreOf: LinearScoreFn,
  bonusKey: TwoPieceBonus['key'] | null,
  bonusScale: number,
  slot4Main?: string,
): { value: number; pieces: ParsedRadarSoul[] } | null {
  const bestSuit = suitSlots.map((list, idx) => pickBestInSlot(list, idx, scoreOf, slot4Main));
  const bestAny = globalSlots.map((list, idx) => pickBestInSlot(list, idx, scoreOf, slot4Main));
  const matching: Array<(ParsedRadarSoul | null)[]> = [];
  if (bonusKey) {
    for (const [otherId, otherSlots] of bySuit.entries()) {
      const two = twoPieceBonusOf(lookupCatalogSuitName(otherId));
      if (two && two.key === bonusKey) {
        matching.push(otherSlots.map((list, idx) => pickBestInSlot(list, idx, scoreOf, slot4Main)));
      }
    }
  }
  let bestTotal = Number.NEGATIVE_INFINITY;
  let bestPieces: ParsedRadarSoul[] | null = null;
  const checkSix = (six: ParsedRadarSoul[]) => {
    let sum = 0;
    for (const item of six) sum += scoreOf(item);
    if (bonusKey) sum += sumTwoPieceForKey(six, bonusKey) * bonusScale;
    if (sum > bestTotal) {
      bestTotal = sum;
      bestPieces = six;
    }
  };
  for (const [a, b] of OFF_PAIRS) {
    const core: ParsedRadarSoul[] = [];
    let ok = true;
    for (let idx = 0; idx < 6; idx++) {
      if (idx === a || idx === b) continue;
      const picked = bestSuit[idx];
      if (!picked) {
        ok = false;
        break;
      }
      core.push(picked);
    }
    if (!ok) continue;
    const [offA, offB] = [bestAny[a], bestAny[b]];
    if (offA && offB) checkSix([...core, offA, offB]);
    const [sameA, sameB] = [bestSuit[a], bestSuit[b]];
    if (sameA && sameB) checkSix([...core, sameA, sameB]);
    for (const mSlots of matching) {
      const [ma, mb] = [mSlots[a], mSlots[b]];
      if (ma && mb) checkSix([...core, ma, mb]);
    }
  }
  if (!bestPieces) return null;
  const sorted = [...(bestPieces as ParsedRadarSoul[])].sort((x, y) => x.position - y.position);
  return { value: bestTotal, pieces: sorted };
}

/**
 * 使用 64 状态位掩码 0-1 背包 DP 精确求解全库散件最佳单维六件组合（与 `solveScatterLinearDp` 严格同构）。
 * 精确覆盖 0~3 套不同普通两件套（2+2+2）、同套 6 件双倍两件套及任意散件混搭，彻底杜绝贪心对第 3/4 件同套二次计加成。
 * @param globalSlots 全库 6 槽位候选桶。
 * @param bySuit 按套装分组的 6 槽位普通套装桶。
 * @param scoreOf 线性单件求值函数。
 * @param bonusKey 可选普通两件套加成属性键。
 * @param bonusScale 两件套加成缩放系数。
 * @param slot4Main 可选 4 号位主属性约束。
 * @returns 最优总分及按 1~6 号位升序排列的 6 件御魂；任一槽位缺失候选时返回 `null`。
 */
export function solveGlobalScatter(
  globalSlots: readonly ParsedRadarSoul[][],
  bySuit: ReadonlyMap<string, ParsedRadarSoul[][]>,
  scoreOf: LinearScoreFn,
  bonusKey: TwoPieceBonus['key'] | null,
  bonusScale: number,
  slot4Main?: string,
): { value: number; pieces: ParsedRadarSoul[] } | null {
  const bestAny = globalSlots.map((list, idx) => pickBestInSlot(list, idx, scoreOf, slot4Main));
  if (bestAny.some((item) => item === null)) return null;
  const validAny = bestAny as ParsedRadarSoul[];
  const evalSix = (six: readonly ParsedRadarSoul[]): number => {
    let sum = 0;
    for (const item of six) sum += scoreOf(item);
    if (bonusKey) sum += sumTwoPieceForKey(six, bonusKey) * bonusScale;
    return sum;
  };
  let bestPieces = [...validAny].sort((x, y) => x.position - y.position);
  let bestVal = evalSix(bestPieces);
  if (!bonusKey || bonusScale <= 0) return { value: bestVal, pieces: bestPieces };

  const dp = new Float64Array(64).fill(Number.NEGATIVE_INFINITY);
  const picks: Array<ParsedRadarSoul[] | null> = Array.from({ length: 64 }, () => null);
  dp[0] = 0;
  picks[0] = [];

  for (const [id, slots] of bySuit.entries()) {
    const two = twoPieceBonusOf(lookupCatalogSuitName(id));
    if (!two || two.key !== bonusKey) continue;
    const setDelta = two.value * bonusScale;
    const suitBest = slots.map((list, idx) => {
      const item = pickBestInSlot(list, idx, scoreOf, slot4Main);
      return item ? { item, score: scoreOf(item) } : null;
    });
    const nextDp = Float64Array.from(dp);
    const nextPicks = picks.slice();

    for (let mask = 0; mask < 64; mask++) {
      if (!Number.isFinite(dp[mask])) continue;
      for (const [a, b] of OFF_PAIRS) {
        const pairBit = (1 << a) | (1 << b);
        if ((mask & pairBit) !== 0) continue;
        const [ba, bb] = [suitBest[a], suitBest[b]];
        if (!ba || !bb) continue;
        const candScore = dp[mask] + ba.score + bb.score + setDelta;
        const nextMask = mask | pairBit;
        if (candScore > nextDp[nextMask]) {
          nextDp[nextMask] = candScore;
          nextPicks[nextMask] = [...(picks[mask] ?? []), ba.item, bb.item];
        }
      }
    }

    if (suitBest.every((entry) => entry !== null)) {
      let sixScore = setDelta * 2;
      const sixItems: ParsedRadarSoul[] = [];
      for (let idx = 0; idx < 6; idx++) {
        sixScore += suitBest[idx]!.score;
        sixItems.push(suitBest[idx]!.item);
      }
      if (sixScore > nextDp[63]) {
        nextDp[63] = sixScore;
        nextPicks[63] = sixItems;
      }
    }

    dp.set(nextDp);
    for (let i = 0; i < 64; i++) picks[i] = nextPicks[i];
  }

  for (let mask = 0; mask < 64; mask++) {
    if (!Number.isFinite(dp[mask]) || !picks[mask]) continue;
    const filled = [...picks[mask]!];
    for (let idx = 0; idx < 6; idx++) {
      if ((mask & (1 << idx)) === 0) filled.push(validAny[idx]);
    }
    const exactVal = evalSix(filled);
    if (exactVal > bestVal) {
      bestVal = exactVal;
      bestPieces = [...filled].sort((x, y) => x.position - y.position);
    }
  }
  return { value: bestVal, pieces: bestPieces };
}
