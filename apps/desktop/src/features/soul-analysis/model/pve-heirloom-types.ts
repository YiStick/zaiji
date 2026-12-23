/** @file 定义首领与普通输出御魂传家宝统计契约、初始腿数+强化手数分档与主属性校验辅助函数。 */
import type { SoulRecord } from '../../../shared/types/account-types';

/** 初始有效腿数 + 强化 5 手全中分档标识：9 = 4腿+5手、8 = 3腿+5手、7 = 2腿+5手。 */
export type HeirloomRollBucket = '9' | '8' | '7';

/** 单颗传家宝御魂条目。 */
export interface PveHeirloomEntry {
  /** 原始御魂记录、套装编号、标准名与号位。 */
  soul: SoulRecord;
  suitId: string;
  suitName: string;
  position: number;
  /** 初始底子腿数（2/3/4 腿）及无速口径下初始命中攻/暴/爆的有效腿数（1~3 腿）。 */
  initialLegs: 2 | 3 | 4;
  initialNoSpeedLegs: number;
  /** 由 randomAttrRolls 核实的有效总事件数（初始有效腿 + 强化 5 手）及无速有效事件数。 */
  totalRolls: number;
  noSpeedRolls: number;
  rollBucket: HeirloomRollBucket;
  /** 是否满足无速纯输出全中与带速输出全中。 */
  matchNoSpeed: boolean;
  matchWithSpeed: boolean;
  /** 首领固有属性键（普通御魂为空）及各副属性总出现次数（初始+强化）。 */
  innateKey: string | null;
  substatRolls: Record<string, number>;
}

/** 按初始有效腿数 + 强化 5 手全中统计的传家宝分布。 */
export interface PveHeirloomRollCounts {
  /** 4腿+5手、3腿+5手与 2腿+5手（及以下）件数。 */
  nine: number;
  eight: number;
  seven: number;
}

/** 按单个套装汇总的传家宝统计。 */
export interface PveHeirloomSuitSummary {
  /** 套装编号、官方标准名及无速/带速命中总件数。 */
  suitId: string;
  suitName: string;
  noSpeedCount: number;
  withSpeedCount: number;
  /** 带速与无速口径按 9/8/7 手分档的件数。 */
  byRolls: PveHeirloomRollCounts;
  noSpeedByRolls: PveHeirloomRollCounts;
}

/** 单一大类（首领输出或普通输出）的传家宝统计摘要。 */
export interface PveHeirloomCategorySummary {
  /** 无速全中、带速全中及仅含速全中件数。 */
  totalNoSpeed: number;
  totalWithSpeed: number;
  speedInclusiveOnlyCount: number;
  /** 无速与带速口径按手数分布。 */
  noSpeedByRolls: PveHeirloomRollCounts;
  withSpeedByRolls: PveHeirloomRollCounts;
  /** 按套装分组统计与命中条目列表（按手数降序）。 */
  bySuit: PveHeirloomSuitSummary[];
  entries: PveHeirloomEntry[];
  /** 缺失 randomAttrRolls 与缺失首领 singleAttr 的资料不足计数。 */
  insufficientRollCount: number;
  insufficientInnateCount: number;
}

/** 首领输出 + 普通输出传家宝聚合报告。 */
export interface PveHeirloomReport {
  /** 首领输出御魂传家宝统计。 */
  bossOutput: PveHeirloomCategorySummary;
  /** 13 套主流普通输出御魂传家宝统计。 */
  normalOutput: PveHeirloomCategorySummary;
}

/** 创建空的手数计数器。@returns 初始全零手数分布。 */
export function emptyRollCounts(): PveHeirloomRollCounts {
  return { nine: 0, eight: 0, seven: 0 };
}

/** 将真实总手数映射为 9/8/7 分档。@param totalRolls 真实事件总手数。@returns 手数分档。 */
export function toRollBucket(totalRolls: number): HeirloomRollBucket {
  if (totalRolls >= 9) return '9';
  if (totalRolls === 8) return '8';
  return '7';
}

/** 递增对应手数分档计数。@param target 目标手数计数对象。@param bucket 分档键。 */
export function addRollBucket(target: PveHeirloomRollCounts, bucket: HeirloomRollBucket): void {
  if (bucket === '9') target.nine += 1;
  else if (bucket === '8') target.eight += 1;
  else target.seven += 1;
}

/** 校验 2/4/6 号位主属性是否对口输出，并区分无速与带速两种口径。 */
export function checkOutputMainAttr(
  position: number,
  baseAttrs: Record<string, unknown> | null | undefined,
): { allowNoSpeed: boolean; allowWithSpeed: boolean } {
  if (!baseAttrs) return { allowNoSpeed: false, allowWithSpeed: false };
  if (position === 1 || position === 3 || position === 5) {
    return { allowNoSpeed: true, allowWithSpeed: true };
  }
  if (position === 2) {
    const isAtk = Object.hasOwn(baseAttrs, 'attackAdditionRate');
    const isSpd = Object.hasOwn(baseAttrs, 'speedAdditionVal');
    return { allowNoSpeed: isAtk, allowWithSpeed: isAtk || isSpd };
  }
  if (position === 4) {
    const isAtk = Object.hasOwn(baseAttrs, 'attackAdditionRate');
    return { allowNoSpeed: isAtk, allowWithSpeed: isAtk };
  }
  const isCritOrCd =
    Object.hasOwn(baseAttrs, 'critRateAdditionVal') ||
    Object.hasOwn(baseAttrs, 'critPowerAdditionVal');
  return { allowNoSpeed: isCritOrCd, allowWithSpeed: isCritOrCd };
}

/** 传家宝单大类累加器状态。 */
export interface HeirloomAccumulator {
  readonly suitMap: Map<string, PveHeirloomSuitSummary>;
  readonly noSpeedByRolls: PveHeirloomRollCounts;
  readonly withSpeedByRolls: PveHeirloomRollCounts;
  readonly entries: PveHeirloomEntry[];
  totalNoSpeed: number;
  totalWithSpeed: number;
  speedInclusiveOnlyCount: number;
  insufficientRollCount: number;
  insufficientInnateCount: number;
}

/** 初始化单大类传家宝累加器。@param targetSuitIds 目标套装编号列表。@param suitNames 套装名称字典。@returns 初始累加器。 */
export function createHeirloomAccumulator(
  targetSuitIds: readonly string[],
  suitNames: Readonly<Record<string, string>>,
): HeirloomAccumulator {
  const suitMap = new Map<string, PveHeirloomSuitSummary>();
  for (const suitId of targetSuitIds) {
    suitMap.set(suitId, {
      suitId,
      suitName: suitNames[suitId] ?? suitId,
      noSpeedCount: 0,
      withSpeedCount: 0,
      byRolls: emptyRollCounts(),
      noSpeedByRolls: emptyRollCounts(),
    });
  }
  return {
    suitMap,
    noSpeedByRolls: emptyRollCounts(),
    withSpeedByRolls: emptyRollCounts(),
    entries: [],
    totalNoSpeed: 0,
    totalWithSpeed: 0,
    speedInclusiveOnlyCount: 0,
    insufficientRollCount: 0,
    insufficientInnateCount: 0,
  };
}

/** 结束单大类传家宝累加并按总手数与号位排序。@param acc 累加器。@returns 聚合摘要。 */
export function finalizeHeirloomAccumulator(acc: HeirloomAccumulator): PveHeirloomCategorySummary {
  acc.entries.sort((a, b) => b.totalRolls - a.totalRolls || a.position - b.position);
  return {
    totalNoSpeed: acc.totalNoSpeed,
    totalWithSpeed: acc.totalWithSpeed,
    speedInclusiveOnlyCount: acc.speedInclusiveOnlyCount,
    noSpeedByRolls: acc.noSpeedByRolls,
    withSpeedByRolls: acc.withSpeedByRolls,
    bySuit: [...acc.suitMap.values()],
    entries: acc.entries,
    insufficientRollCount: acc.insufficientRollCount,
    insufficientInnateCount: acc.insufficientInnateCount,
  };
}
