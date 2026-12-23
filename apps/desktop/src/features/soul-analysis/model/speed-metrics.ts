/** @file 核算真 17、假 17、真 16、满速、头尾四档清单与 1~6 号位速度分布指标。 */
import type { AnalyzableSoul, SoulBuckets } from './soul-buckets';
import type {
  HeadTailEntry,
  HeadTailSummary,
  SlotSpeedSummary,
  SpeedOverviewMetrics,
  SpeedThresholdKey,
} from './speed-types';

/**
 * 严格依据 `randomAttrRolls` 判断单件六星 +15 御魂是否为满速（初始带速度 + 强化 5 手全中速度）。
 * 2 号位额外要求主属性为速度；缺失 `randomAttrRolls` 返回 null，严禁数值反推。
 * @param item 标准化御魂条目。
 * @returns 真/假，或数据不足返回 null。
 */
export function isFullSpeedSoul(item: AnalyzableSoul): boolean | null {
  if (item.level !== 15) return false;
  if (item.position === 2 && item.mainAttr !== 'speedAdditionVal') return false;
  if (!item.rollInfo) return null;
  return item.rollInfo.counts.speedAdditionVal === 5;
}

/** 判断是否为真 17（原始副速度 `>= 17.000`）。@param item 御魂条目。@returns 是否达标。 */
function isTrue17Speed(item: AnalyzableSoul): boolean {
  return item.speedSub >= 17;
}

/** 判断是否为真 16（原始副速度严格大于 `16.000`）。@param item 御魂条目。@returns 是否达标。 */
function isTrue16Speed(item: AnalyzableSoul): boolean {
  return item.speedSub > 16;
}

/** 判断是否为假 17（原始副速度 `>= 16.500 && < 17.000`，不含真 17）。@param item 御魂条目。@returns 是否达标。 */
function isFake17Speed(item: AnalyzableSoul): boolean {
  return item.speedSub >= 16.5 && item.speedSub < 17;
}

/**
 * 检查单件御魂是否命中指定的头尾筛选门槛。
 * @param item 标准化御魂条目。
 * @param threshold 四档门槛标识。
 * @returns 是否命中。
 */
function matchesSpeedThreshold(item: AnalyzableSoul, threshold: SpeedThresholdKey): boolean {
  if (threshold === 'true17') return isTrue17Speed(item);
  if (threshold === 'fake17') return isFake17Speed(item);
  if (threshold === 'true16') return isTrue16Speed(item);
  return isFullSpeedSoul(item) === true;
}

/** 构造头尾明细项。@param item 御魂条目。@returns 展示条目。 */
function toHeadTailEntry(item: AnalyzableSoul): HeadTailEntry {
  return {
    soul: item.soul,
    uid: item.uid,
    suitId: item.suitId,
    suitName: item.suitName,
    position: item.position,
    mainAttr: item.mainAttr ?? '',
    subSpeed: item.speedSub,
    totalSpeed: item.speedTotal,
    isFullSpeed: isFullSpeedSoul(item),
  };
}

/** 按副速度降序排序头尾列表。@param entries 头尾条目。@returns 排序后的只读数组。 */
function sortHeadTail(entries: HeadTailEntry[]): readonly HeadTailEntry[] {
  return entries.sort((left, right) => right.subSpeed - left.subSpeed);
}

/** 四档门槛键顺序列表。 */
const THRESHOLD_KEYS: readonly SpeedThresholdKey[] = ['true17', 'fake17', 'true16', 'full6'];

/** 单趟扫描 2 号位（头）与 4 号位（命中/抵抗尾）同时归集四档头尾清单，避免四次全库扫描。 */
function buildAllHeadTails(buckets: SoulBuckets): Record<SpeedThresholdKey, HeadTailSummary> {
  const bucketsMap: Record<
    SpeedThresholdKey,
    { heads: HeadTailEntry[]; hitTails: HeadTailEntry[]; resistTails: HeadTailEntry[] }
  > = {
    true17: { heads: [], hitTails: [], resistTails: [] },
    fake17: { heads: [], hitTails: [], resistTails: [] },
    true16: { heads: [], hitTails: [], resistTails: [] },
    full6: { heads: [], hitTails: [], resistTails: [] },
  };

  /** 2 号位仅遍历 `bySlot[1]` 归集主速度头。 */
  for (const item of buckets.bySlot[1]) {
    if (item.mainAttr !== 'speedAdditionVal') continue;
    let cached: HeadTailEntry | null = null;
    for (const key of THRESHOLD_KEYS) {
      if (!matchesSpeedThreshold(item, key)) continue;
      if (!cached) cached = toHeadTailEntry(item);
      bucketsMap[key].heads.push(cached);
    }
  }

  /** 4 号位仅遍历 `bySlot[3]` 归集主命中尾与主抵抗尾。 */
  for (const item of buckets.bySlot[3]) {
    const isHit = item.mainAttr === 'debuffEnhance';
    const isRes = item.mainAttr === 'debuffResist';
    if (!isHit && !isRes) continue;
    let cached: HeadTailEntry | null = null;
    for (const key of THRESHOLD_KEYS) {
      if (!matchesSpeedThreshold(item, key)) continue;
      if (!cached) cached = toHeadTailEntry(item);
      if (isHit) bucketsMap[key].hitTails.push(cached);
      else bucketsMap[key].resistTails.push(cached);
    }
  }

  return {
    true17: {
      heads: sortHeadTail(bucketsMap.true17.heads),
      hitTails: sortHeadTail(bucketsMap.true17.hitTails),
      resistTails: sortHeadTail(bucketsMap.true17.resistTails),
    },
    fake17: {
      heads: sortHeadTail(bucketsMap.fake17.heads),
      hitTails: sortHeadTail(bucketsMap.fake17.hitTails),
      resistTails: sortHeadTail(bucketsMap.fake17.resistTails),
    },
    true16: {
      heads: sortHeadTail(bucketsMap.true16.heads),
      hitTails: sortHeadTail(bucketsMap.true16.hitTails),
      resistTails: sortHeadTail(bucketsMap.true16.resistTails),
    },
    full6: {
      heads: sortHeadTail(bucketsMap.full6.heads),
      hitTails: sortHeadTail(bucketsMap.full6.hitTails),
      resistTails: sortHeadTail(bucketsMap.full6.resistTails),
    },
  };
}

/**
 * 统计板块一顶部的真 17 / 真 16 / 满速计数、分号位高速分布以及四档头尾清单。
 * @param buckets 预分桶后的御魂数据。
 * @returns 顶部总览指标对象。
 */
export function computeSpeedOverview(buckets: SoulBuckets): SpeedOverviewMetrics {
  let true17Count = 0;
  let fake17Count = 0;
  let true16Count = 0;
  let fullSpeedCount = 0;
  let unknownRollCount = 0;

  const slotStats: SlotSpeedSummary[] = buckets.bySlot.map((slotItems, slotIndex) => {
    let maxSubSpeed = 0;
    let slotFull = 0;
    let slot17 = 0;
    let slotFake17 = 0;
    let slot16 = 0;

    for (const item of slotItems) {
      if (item.speedSub > maxSubSpeed) maxSubSpeed = item.speedSub;
      if (isTrue17Speed(item)) {
        slot17 += 1;
        true17Count += 1;
      }
      if (isFake17Speed(item)) {
        slotFake17 += 1;
        fake17Count += 1;
      }
      if (isTrue16Speed(item)) {
        slot16 += 1;
        true16Count += 1;
      }
      const full = isFullSpeedSoul(item);
      if (full === true) {
        slotFull += 1;
        fullSpeedCount += 1;
      } else if (full === null) {
        unknownRollCount += 1;
      }
    }

    return {
      position: slotIndex + 1,
      maxSubSpeed,
      fullSpeedCount: slotFull,
      true17Count: slot17,
      fake17Count: slotFake17,
      true16Count: slot16,
    };
  });

  const headTailByThreshold = buildAllHeadTails(buckets);

  return {
    true17Count,
    fake17Count,
    true16Count,
    fullSpeedCount,
    unknownRollCount,
    slotStats,
    headTailByThreshold,
  };
}
