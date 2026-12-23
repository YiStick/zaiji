/** @file 御魂雷达单维线性精确求解器：15种四件布局+两件套匹配解析解与全库散件2+2+2求解。 */
import type { ParsedRadarSoul, TwoPieceBonus } from './radar-metrics';
import soulCatalog from '../../../shared/catalog/data/soul-catalog.json';
import { sumTwoPieceForKey, twoPieceBonusOf } from './radar-metrics';

/** 套装编号到名称索引。 */
const CATALOG_NAMES: Readonly<Record<string, string>> = soulCatalog;

/** 6 个位置任选 2 个作为散件槽位的全部 15 种组合。 */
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

/** 从单槽位列表中选出目标值最高的御魂。@param list 候选。@param slotIdx 槽位。@param scoreOf 评分函数。@param slot4Main 4号位限制。@returns 最优件。 */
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

/** 精确解析解：在 15 种四件布局 + 匹配两件套组合中求单套装线性单维最大值。 */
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
      const two = twoPieceBonusOf(CATALOG_NAMES[otherId] ?? '');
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
    const offA = bestAny[a];
    const offB = bestAny[b];
    if (offA && offB) checkSix([...core, offA, offB]);
    const sameA = bestSuit[a];
    const sameB = bestSuit[b];
    if (sameA && sameB) checkSix([...core, sameA, sameB]);
    for (const mSlots of matching) {
      const ma = mSlots[a];
      const mb = mSlots[b];
      if (ma && mb) checkSix([...core, ma, mb]);
    }
  }
  if (!bestPieces) return null;
  const sorted = [...(bestPieces as ParsedRadarSoul[])].sort((x, y) => x.position - y.position);
  return { value: bestTotal, pieces: sorted };
}

/** 求解全库散件最佳单维六件组合，同时尝试匹配同两件套（如防御 2+2+2）。 */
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
  let bestPieces = bestAny as ParsedRadarSoul[];
  const evalSix = (six: ParsedRadarSoul[]) => {
    let sum = 0;
    for (const item of six) sum += scoreOf(item);
    if (bonusKey) sum += sumTwoPieceForKey(six, bonusKey) * bonusScale;
    return sum;
  };
  let bestVal = evalSix(bestPieces);
  if (!bonusKey) return { value: bestVal, pieces: bestPieces };
  const suitBest: Array<{ id: string; slots: (ParsedRadarSoul | null)[] }> = [];
  for (const [id, slots] of bySuit.entries()) {
    const two = twoPieceBonusOf(CATALOG_NAMES[id] ?? '');
    if (two && two.key === bonusKey) {
      suitBest.push({
        id,
        slots: slots.map((list, idx) => pickBestInSlot(list, idx, scoreOf, slot4Main)),
      });
    }
  }
  const virtualBonus = bonusKey === 'defenseRate' ? 0.15 * bonusScale : 0.075 * bonusScale;
  const greedy: ParsedRadarSoul[] = [];
  const usedCounts = new Map<string, number>();
  for (let idx = 0; idx < 6; idx++) {
    let pick = bestAny[idx] as ParsedRadarSoul;
    let pickScore = scoreOf(pick);
    for (const candSuit of suitBest) {
      const cand = candSuit.slots[idx];
      if (!cand) continue;
      const cnt = usedCounts.get(candSuit.id) ?? 0;
      const bonusAdj = cnt % 2 === 1 ? virtualBonus * 2 : virtualBonus;
      if (scoreOf(cand) + bonusAdj > pickScore) {
        pickScore = scoreOf(cand) + bonusAdj;
        pick = cand;
      }
    }
    greedy.push(pick);
    usedCounts.set(pick.suitId, (usedCounts.get(pick.suitId) ?? 0) + 1);
  }
  const greedyVal = evalSix(greedy);
  if (greedyVal > bestVal) {
    bestVal = greedyVal;
    bestPieces = greedy;
  }
  return { value: bestVal, pieces: bestPieces };
}
