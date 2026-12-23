/** @file 御魂分析公共分桶与单趟标准化索引构建，兼容 0~14 级胚子与 +15 满级御魂。 */
import {
  assistSuitNames,
  bossSuitNames,
  suitNameById,
} from '../../../shared/catalog/soul-suit-index';
import type { SoulRecord } from '../../../shared/types/account-types';
import { soulInnateAttrs } from '../../souls/bonuses';
import { soulPosition, soulStar } from '../../souls/souls';
import type {
  AnalyzableSoul,
  BucketDiagnostics,
  ParsedRollInfo,
  SoulBuckets,
} from './soul-buckets-types';
import { parseSoulRollInfo, readNumericAttrs } from './soul-roll-parser';

export type { AnalyzableSoul, BucketDiagnostics, ParsedRollInfo, SoulBuckets };
export { parseSoulRollInfo };

/** 套装编号到标准名称的只读索引；复用共享只读集合避免重复构建。 */
const catalogNames: Readonly<Record<string, string>> = suitNameById;
const assistNames = assistSuitNames;
const bossNames = bossSuitNames;

/** 为套装映射表获取或初始化 6 个号位桶。@param map 目标映射表。@param suitId 套装编号。@returns 六号位可变数组。 */
function getOrCreateSuitSlots(
  map: Map<string, AnalyzableSoul[][]>,
  suitId: string,
): AnalyzableSoul[][] {
  let slots = map.get(suitId);
  if (!slots) {
    slots = [[], [], [], [], [], []];
    map.set(suitId, slots);
  }
  return slots;
}

/** 将单条御魂标准化为分析条目。@param soul 原始记录。@param index 库存序号。@returns 分析条目及固有状态。 */
function toAnalyzable(
  soul: SoulRecord,
  index: number,
  position: number,
  star: number,
  level: number,
  suitId: string,
  suitName: string,
): { item: AnalyzableSoul | null; missingInnate: boolean } {
  const innateRaw = soulInnateAttrs(soul);
  if (innateRaw === null) return { item: null, missingInnate: true };
  let innateAttr: { readonly key: string; readonly value: number } | null = null;
  if (innateRaw !== false) {
    const first = Object.entries(innateRaw)[0];
    if (first) innateAttr = { key: first[0], value: first[1] };
  }
  const baseValues = readNumericAttrs(soul.baseAttrs);
  const subValues = readNumericAttrs(soul.randomAttrs);
  const mainEntry = Object.entries(baseValues)[0];
  const totalOf = (key: string): number =>
    (baseValues[key] ?? 0) +
    (subValues[key] ?? 0) +
    (innateAttr && innateAttr.key === key ? innateAttr.value : 0);
  const uid =
    soul.uid != null && String(soul.uid).trim() !== '' ? String(soul.uid) : `index-${index}`;
  return {
    missingInnate: false,
    item: {
      soul,
      uid,
      suitId,
      suitName,
      position,
      star,
      level,
      mainAttr: mainEntry ? mainEntry[0] : null,
      mainValue: mainEntry ? mainEntry[1] : 0,
      baseValues,
      subValues,
      innateAttr,
      isBoss: bossNames.has(suitName),
      speedSub: subValues.speedAdditionVal ?? 0,
      speedTotal: totalOf('speedAdditionVal'),
      critTotal: totalOf('critRateAdditionVal'),
      hitTotal: totalOf('debuffEnhance'),
      resistTotal: totalOf('debuffResist'),
      rollInfo: parseSoulRollInfo(soul),
    },
  };
}

/**
 * 一次性扫描快照御魂并构建六星 +15 池、0~14 级胚子池、O(1) 查找表与分桶索引。
 * @param souls 快照中的原始御魂数组。
 * @returns 分桶结果与数据完整性诊断。
 */
export function buildSoulBuckets(souls: readonly SoulRecord[] | null | undefined): SoulBuckets {
  const list = Array.isArray(souls) ? souls : [];
  const maxSixStar: AnalyzableSoul[] = [];
  const embryos: AnalyzableSoul[] = [];
  const bySlot: AnalyzableSoul[][] = [[], [], [], [], [], []];
  const bySuitSlot = new Map<string, AnalyzableSoul[][]>();
  const embryoBySuitSlot = new Map<string, AnalyzableSoul[][]>();
  const maxByUid = new Map<string, AnalyzableSoul>();
  const fastestBySlot: Array<AnalyzableSoul | null> = [null, null, null, null, null, null];
  const missingInnateMaxBySuit = new Map<string, number>();
  let excludedAssistCount = 0;
  let excludedLowStarCount = 0;
  let missingRollsCount = 0;
  let missingInnateCount = 0;
  let missingBossInnateCount = 0;

  for (let index = 0; index < list.length; index++) {
    const soul = list[index];
    const suitId = soul.suitId != null ? String(soul.suitId) : '';
    const suitName = catalogNames[suitId] ?? soul.name ?? '未识别御魂';
    if (assistNames.has(suitName)) {
      excludedAssistCount += 1;
      continue;
    }
    const position = soulPosition(soul.equipId);
    const star = soulStar(soul.equipId);
    const level = soul.strongLevel;
    if (
      position === null ||
      star !== 6 ||
      typeof level !== 'number' ||
      !Number.isInteger(level) ||
      level < 0 ||
      level > 15
    ) {
      excludedLowStarCount += 1;
      continue;
    }
    const built = toAnalyzable(soul, index, position, star, level, suitId, suitName);
    if (built.missingInnate || !built.item) {
      missingInnateCount += 1;
      if (bossNames.has(suitName)) missingBossInnateCount += 1;
      if (level === 15 && Boolean(catalogNames[suitId])) {
        missingInnateMaxBySuit.set(suitId, (missingInnateMaxBySuit.get(suitId) ?? 0) + 1);
      }
      continue;
    }
    const item = built.item;
    if (level === 15) {
      if (item.rollInfo === null) missingRollsCount += 1;
      maxSixStar.push(item);
      maxByUid.set(item.uid, item);
      const slotIdx = position - 1;
      bySlot[slotIdx].push(item);
      const curFastest = fastestBySlot[slotIdx];
      if (!curFastest || item.speedTotal > curFastest.speedTotal) fastestBySlot[slotIdx] = item;
      getOrCreateSuitSlots(bySuitSlot, suitId)[slotIdx].push(item);
    } else {
      embryos.push(item);
      getOrCreateSuitSlots(embryoBySuitSlot, suitId)[position - 1].push(item);
    }
  }

  return {
    maxSixStar,
    embryos,
    bySlot,
    bySuitSlot,
    embryoBySuitSlot,
    maxByUid,
    fastestBySlot,
    missingInnateMaxBySuit,
    missingBossInnateCount,
    diagnostics: {
      totalSouls: list.length,
      sixStarMaxCount: maxSixStar.length,
      excludedAssistCount,
      excludedLowStarCount,
      missingRollsCount,
      missingInnateCount,
      embryoCount: embryos.length,
    },
  };
}
