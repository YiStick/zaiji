/** @file 板块一各细分模式求解子函数：散件 1~4 速、命抗模式、满暴输出与剩余最快套装。 */
import soulCatalog from '../../../shared/catalog/data/soul-catalog.json';
import type { AnalyzableSoul, SoulBuckets } from './soul-buckets';
import { ALL_NORMAL_SET_IDS, BASIC_NAMED_SET_IDS } from './speed-groups';
import { solveConstrainedSpeed } from './speed-solver-constrained';
import {
  buildIncompleteSpeedResult,
  buildReadySpeedResult,
  solvePureSetSpeed,
  solveScatterFilteredSpeed,
} from './speed-solver-core';
import type { SpeedGroupItemDef, SpeedSetResult } from './speed-types';

/** 套装编号到标准名称索引。 */
const catalogNames: Readonly<Record<string, string>> = soulCatalog;

/** 4 号位主属性谓词工厂。@param mainAttr 目标 4 号主属性键。@returns 槽位过滤器。 */
function slot4MainFilter(mainAttr: string): (item: AnalyzableSoul) => boolean {
  return (item) => item.position !== 4 || item.mainAttr === mainAttr;
}

/** 计算散件 1~4 速（严格按号位顺位独立取件，组内零实例复用）。@param buckets 分桶数据。@returns 4 顺位结果数组。 */
export function solveScatterRanks(
  buckets: SoulBuckets,
): ReadonlyArray<{ pieces: readonly AnalyzableSoul[]; soulSpeed: number } | null> {
  const sortedSlots = buckets.bySlot.map((items) =>
    [...items].sort((left, right) => right.speedTotal - left.speedTotal),
  );
  const results: Array<{ pieces: readonly AnalyzableSoul[]; soulSpeed: number } | null> = [];
  for (let rank = 0; rank < 4; rank++) {
    const pieces: AnalyzableSoul[] = [];
    let speedSum = 0;
    let complete = true;
    for (let slot = 0; slot < 6; slot++) {
      const pick = sortedSlots[slot][rank];
      if (!pick) {
        complete = false;
        break;
      }
      pieces.push(pick);
      speedSum += pick.speedTotal;
    }
    results.push(complete ? { pieces, soulSpeed: speedSum } : null);
  }
  return results;
}

/** 统一求解命中或抵抗模式下的散件/套装一速。@param params 求解参数。@returns 完整结果项。 */
export function solveStatModeItem(params: {
  def: SpeedGroupItemDef;
  buckets: SoulBuckets;
  suitId: string | null;
  attr: 'hit' | 'resist';
  isThresholdMode: boolean;
  precomputedAnySet?: ReadonlyArray<AnalyzableSoul | null>;
}): SpeedSetResult {
  const { def, buckets, suitId, attr, isThresholdMode, precomputedAnySet } = params;
  const mainKey = attr === 'hit' ? 'debuffEnhance' : 'debuffResist';
  const statLabel = attr === 'hit' ? '总效果命中' : '总效果抵抗';
  const mainName = attr === 'hit' ? '主命中' : '主抵抗';
  const suitName = suitId ? (catalogNames[suitId] ?? def.label) : null;
  let solved: {
    pieces: readonly AnalyzableSoul[];
    soulSpeed: number;
    statTotal?: number;
  } | null;
  if (isThresholdMode) {
    solved = solveConstrainedSpeed(buckets, suitId, attr, 1.5, 0);
  } else if (suitId) {
    solved = solvePureSetSpeed(buckets, suitId, slot4MainFilter(mainKey), precomputedAnySet);
  } else {
    solved = solveScatterFilteredSpeed(buckets, slot4MainFilter(mainKey), precomputedAnySet);
  }
  if (!solved) {
    const note = isThresholdMode
      ? `无法凑齐${statLabel} ≥150%`
      : `未成套或缺少 4 号位${mainName}六星 +15`;
    return buildIncompleteSpeedResult({
      id: def.id,
      label: def.label,
      category: def.category,
      suitId,
      note,
    });
  }
  const statTotal = solved.statTotal ?? null;
  return buildReadySpeedResult({
    id: def.id,
    label: def.label,
    category: def.category,
    suitId,
    resolvedSuitId: suitId,
    resolvedSuitName: suitName,
    pieces: solved.pieces,
    soulSpeed: solved.soulSpeed,
    extraStatLabel: statTotal !== null ? statLabel : null,
    extraStatValue: statTotal,
    note: isThresholdMode ? `${statLabel} ≥150% 极限速` : `4 号位${mainName}极限速`,
  });
}

/** 自动检索基础分组外最快的一套普通四件套一速。@param buckets 分桶数据。@param def 定义项。@returns 求解结果。 */
export function solveOtherBestSet(buckets: SoulBuckets, def: SpeedGroupItemDef): SpeedSetResult {
  let bestSuitId: string | null = null;
  let bestSolution: { pieces: readonly AnalyzableSoul[]; soulSpeed: number } | null = null;
  for (const suitId of ALL_NORMAL_SET_IDS) {
    if (BASIC_NAMED_SET_IDS.has(suitId)) continue;
    const solution = solvePureSetSpeed(buckets, suitId);
    if (!solution) continue;
    if (!bestSolution || solution.soulSpeed > bestSolution.soulSpeed) {
      bestSolution = solution;
      bestSuitId = suitId;
    }
  }
  if (!bestSolution || !bestSuitId) {
    return buildIncompleteSpeedResult({
      id: def.id,
      label: def.label,
      category: def.category,
      suitId: null,
      note: '剩余普通套装暂无可成四件套的六星 +15 组合',
    });
  }
  const resolvedSuitName = catalogNames[bestSuitId] ?? bestSuitId;
  return buildReadySpeedResult({
    id: def.id,
    label: def.label,
    category: def.category,
    suitId: null,
    resolvedSuitId: bestSuitId,
    resolvedSuitName,
    pieces: bestSolution.pieces,
    soulSpeed: bestSolution.soulSpeed,
    extraStatLabel: null,
    extraStatValue: null,
    note: `自动命中剩余最快套装：${resolvedSuitName}`,
  });
}

/** 求解输出套装满暴极限速度。@param def 定义项。@param buckets 分桶数据。@param baseCrit 基础暴击率。@returns 求解结果。 */
export function solveFullCritOffenseItem(
  def: SpeedGroupItemDef,
  buckets: SoulBuckets,
  baseCrit: number,
): SpeedSetResult {
  const suitId = def.suitId ?? '';
  const suitName = catalogNames[suitId] ?? def.label;
  const solved = solveConstrainedSpeed(buckets, suitId, 'crit', 1.0, baseCrit);
  if (!solved) {
    return buildIncompleteSpeedResult({
      id: def.id,
      label: def.label,
      category: def.category,
      suitId,
      note: `无法在基础暴击 ${Math.round(baseCrit * 100)}% 下成套满暴`,
    });
  }
  return buildReadySpeedResult({
    id: def.id,
    label: def.label,
    category: def.category,
    suitId,
    resolvedSuitId: suitId,
    resolvedSuitName: suitName,
    pieces: solved.pieces,
    soulSpeed: solved.soulSpeed,
    extraStatLabel: `总暴击（含${Math.round(baseCrit * 100)}%基础）`,
    extraStatValue: solved.statTotal,
    note: '满暴 ≥100% 输出极限速',
  });
}
