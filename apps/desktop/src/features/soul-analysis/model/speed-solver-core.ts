/** @file 一速御魂 22 掩码精确解析解与统一结果构造辅助函数。 */
import type { AnalyzableSoul, SoulBuckets } from './soul-buckets';
import { isFullSpeedSoul } from './speed-metrics';
import type { SpeedGroupCategory, SpeedSetResult, SpeedSlotPiece } from './speed-types';

/** 按单槽谓词提取最快一件。@param items 候选数组。@param filter 可选过滤函数。@returns 最快件或 null。 */
export function fastestOf(
  items: readonly AnalyzableSoul[],
  filter?: (item: AnalyzableSoul) => boolean,
): AnalyzableSoul | null {
  let best: AnalyzableSoul | null = null;
  for (const item of items) {
    if (filter && !filter(item)) continue;
    if (!best || item.speedTotal > best.speedTotal) best = item;
  }
  return best;
}

/**
 * 预计算 1~6 号位散件最快单件（带 4 号位主属性过滤时仅扫描 4 号位，其余号位 O(1) 复用 `fastestBySlot`）。
 * @param buckets 预分桶数据。
 * @param slot4MainAttr 可选 4 号位主属性限制键。
 * @returns 长度为 6 的每号位最快单件数组。
 */
export function buildFastestAnySlots(
  buckets: SoulBuckets,
  slot4MainAttr?: string,
): ReadonlyArray<AnalyzableSoul | null> {
  if (!slot4MainAttr) return buckets.fastestBySlot;
  const slots = [...buckets.fastestBySlot];
  slots[3] = fastestOf(buckets.bySlot[3], (item) => item.mainAttr === slot4MainAttr);
  return slots;
}

/**
 * 使用 22 掩码精确解析解求解指定四件套极限速度（支持可选号位过滤，如 4 号主命中/主抵抗）。
 * @param buckets 预分桶数据。
 * @param suitId 目标四件套编号。
 * @param slotFilter 可选号位谓词。
 * @param precomputedAnySet 可选预计算的 1~6 号位散件最快数组，避免重复全槽扫描。
 * @returns 最优 6 件及御魂总速度，缺件返回 null。
 */
export function solvePureSetSpeed(
  buckets: SoulBuckets,
  suitId: string,
  slotFilter?: (item: AnalyzableSoul) => boolean,
  precomputedAnySet?: ReadonlyArray<AnalyzableSoul | null>,
): { pieces: readonly AnalyzableSoul[]; soulSpeed: number } | null {
  const suitSlots = buckets.bySuitSlot.get(suitId);
  if (!suitSlots) return null;
  const inSet: (AnalyzableSoul | null)[] = [];
  const anySet: ReadonlyArray<AnalyzableSoul | null> =
    precomputedAnySet ??
    (slotFilter
      ? buckets.bySlot.map((items) => fastestOf(items, slotFilter))
      : buckets.fastestBySlot);
  for (let slot = 0; slot < 6; slot++) {
    inSet.push(fastestOf(suitSlots[slot], slotFilter));
  }
  let bestSpeed = -Infinity;
  let bestPieces: AnalyzableSoul[] | null = null;
  for (let mask = 0; mask < 64; mask++) {
    let bits = 0;
    for (let slot = 0; slot < 6; slot++) {
      if ((mask & (1 << slot)) !== 0) bits += 1;
    }
    if (bits < 4) continue;
    let total = 0;
    const candidate: AnalyzableSoul[] = [];
    let valid = true;
    for (let slot = 0; slot < 6; slot++) {
      const pick = (mask & (1 << slot)) !== 0 ? inSet[slot] : anySet[slot];
      if (!pick) {
        valid = false;
        break;
      }
      total += pick.speedTotal;
      candidate.push(pick);
    }
    if (valid && total > bestSpeed) {
      bestSpeed = total;
      bestPieces = candidate;
    }
  }
  return bestPieces ? { pieces: bestPieces, soulSpeed: bestSpeed } : null;
}

/** 求解散件 4 号位主属性过滤极限速度。@param buckets 分桶数据。@param filter 槽位谓词。@param precomputedAnySet 可选预计算最快散件数组。@returns 最优组合或 null。 */
export function solveScatterFilteredSpeed(
  buckets: SoulBuckets,
  filter: (item: AnalyzableSoul) => boolean,
  precomputedAnySet?: ReadonlyArray<AnalyzableSoul | null>,
): { pieces: readonly AnalyzableSoul[]; soulSpeed: number } | null {
  const pieces: AnalyzableSoul[] = [];
  let speedSum = 0;
  for (let slot = 0; slot < 6; slot++) {
    const best = precomputedAnySet
      ? precomputedAnySet[slot]
      : fastestOf(buckets.bySlot[slot], filter);
    if (!best) return null;
    pieces.push(best);
    speedSum += best.speedTotal;
  }
  return { pieces, soulSpeed: speedSum };
}

/** 构造已成套的一速结果，自动识别最弱槽位与下一整数关口差值。@param params 装配参数。@returns 完整结果。 */
export function buildReadySpeedResult(params: {
  id: string;
  label: string;
  category: SpeedGroupCategory;
  suitId: string | null;
  resolvedSuitId: string | null;
  resolvedSuitName: string | null;
  pieces: readonly AnalyzableSoul[];
  soulSpeed: number;
  extraStatLabel: string | null;
  extraStatValue: number | null;
  note: string | null;
}): SpeedSetResult {
  const sorted = [...params.pieces].sort((left, right) => left.position - right.position);
  let weakestSlot = sorted[0]?.position ?? null;
  let lowestScore = Infinity;
  const mapped: SpeedSlotPiece[] = sorted.map((item) => {
    const normalizedSub = item.position === 2 ? item.speedTotal - 57 : item.speedSub;
    if (normalizedSub < lowestScore) {
      lowestScore = normalizedSub;
      weakestSlot = item.position;
    }
    return {
      position: item.position,
      soul: item.soul,
      uid: item.uid,
      suitId: item.suitId,
      suitName: item.suitName,
      totalSpeed: item.speedTotal,
      subSpeed: item.speedSub,
      mainAttr: item.mainAttr,
      isFullSpeed: isFullSpeedSoul(item),
    };
  });
  const nextIntegerTarget = Math.floor(params.soulSpeed) + 1;
  return {
    id: params.id,
    label: params.label,
    category: params.category,
    suitId: params.suitId,
    resolvedSuitId: params.resolvedSuitId,
    resolvedSuitName: params.resolvedSuitName,
    status: 'ready',
    soulSpeed: params.soulSpeed,
    pieces: mapped,
    weakestSlot,
    nextIntegerTarget,
    gapToNextInteger: Math.max(0, nextIntegerTarget - params.soulSpeed),
    extraStatLabel: params.extraStatLabel,
    extraStatValue: params.extraStatValue,
    note: params.note,
  };
}

/** 构造未成套结果。@param params 基本信息与缺件说明。@returns 未成套状态对象。 */
export function buildIncompleteSpeedResult(params: {
  id: string;
  label: string;
  category: SpeedGroupCategory;
  suitId: string | null;
  note: string;
}): SpeedSetResult {
  return {
    id: params.id,
    label: params.label,
    category: params.category,
    suitId: params.suitId,
    resolvedSuitId: null,
    resolvedSuitName: null,
    status: 'incomplete',
    soulSpeed: null,
    pieces: [],
    weakestSlot: null,
    nextIntegerTarget: null,
    gapToNextInteger: null,
    extraStatLabel: null,
    extraStatValue: null,
    note: params.note,
  };
}
