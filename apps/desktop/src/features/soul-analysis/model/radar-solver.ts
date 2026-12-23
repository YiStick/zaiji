/** @file 御魂雷达总入口：编排全局八维、18套核心、全持有套装检索与最多三套叠加对比。 */
import type { SoulRecord } from '../../../shared/types/account-types';
import type {
  AccountRadarReport,
  RadarAnalyzeOptions,
  RadarAxisId,
  RadarAxisResult,
  RadarCompareOverlay,
  SuitRadarReport,
} from './radar-types';
import type { ParsedRadarSoul } from './radar-metrics';
import soulCatalog from '../../../shared/catalog/data/soul-catalog.json';
import { ALL_SINGLE_SUIT_AXES, RADAR_CORE_SUIT_IDS, RADAR_RULE_VERSION } from './radar-config';
import { prepareRadarInventory, prepareRadarInventoryFromBuckets } from './radar-metrics';
import { analyzeSingleSuit } from './radar-suit';
import { buildGlobalRadarAxes } from './radar-global';
import { buildHighlights, buildProfileTags } from './radar-highlights';

/** 套装编号到名称索引。 */
const CATALOG_NAMES: Readonly<Record<string, string>> = soulCatalog;

/** 按套装编号 × 1~6 号位建立索引桶。@param mature 六星+15成品。@returns 全局桶与分套装桶。 */
function buildSlotBuckets(mature: readonly ParsedRadarSoul[]) {
  const globalBySlot: ParsedRadarSoul[][] = [[], [], [], [], [], []];
  const bySuit = new Map<string, ParsedRadarSoul[][]>();
  for (const item of mature) {
    const slotIdx = item.position - 1;
    globalBySlot[slotIdx].push(item);
    if (!item.isBoss && item.suitId) {
      let slots = bySuit.get(item.suitId);
      if (!slots) {
        slots = [[], [], [], [], [], []];
        bySuit.set(item.suitId, slots);
      }
      slots[slotIdx].push(item);
    }
  }
  return { globalBySlot, bySuit };
}

/**
 * 计算账号御魂雷达完整报告（全局八维 + 18 套核心 + 全部持有套装 + 优劣势 Top3）。
 * @param souls 账号快照原始御魂数组。
 * @param options 可选参数（如外部 PVE 面板缓存复用）。
 * @returns 完整御魂雷达分析报告。
 */
export function analyzeAccountRadar(
  souls: readonly SoulRecord[],
  options?: RadarAnalyzeOptions,
): AccountRadarReport {
  const inv = options?.buckets
    ? prepareRadarInventoryFromBuckets(options.buckets)
    : prepareRadarInventory(souls);
  const { globalBySlot, bySuit } = buildSlotBuckets(inv.mature);
  const embryosBySuit = new Map<string, ParsedRadarSoul[]>();
  for (const item of inv.embryos) {
    const list = embryosBySuit.get(item.suitId) ?? [];
    list.push(item);
    embryosBySuit.set(item.suitId, list);
  }
  const emptySlots: ParsedRadarSoul[][] = [[], [], [], [], [], []];
  const suitCache = new Map<string, SuitRadarReport>();
  const getSuit = (suitId: string): SuitRadarReport => {
    const cached = suitCache.get(suitId);
    if (cached) return cached;
    const report = analyzeSingleSuit(
      suitId,
      bySuit.get(suitId) ?? emptySlots,
      globalBySlot,
      bySuit,
      embryosBySuit.get(suitId) ?? [],
      options?.pveCache?.bySuitId[suitId],
    );
    suitCache.set(suitId, report);
    return report;
  };
  const coreSuits = RADAR_CORE_SUIT_IDS.map(getSuit);
  const ownedIds = new Set<string>([...bySuit.keys(), ...embryosBySuit.keys()]);
  const allOwnedSuits = [...ownedIds]
    .filter((id) => Boolean(CATALOG_NAMES[id]))
    .map(getSuit)
    .sort((a, b) => b.totalSixStar15 - a.totalSixStar15 || a.suitId.localeCompare(b.suitId));

  const { globalAxes, uniqueEmbCount } = buildGlobalRadarAxes(
    inv,
    globalBySlot,
    bySuit,
    coreSuits,
    allOwnedSuits,
  );
  const { strengths, weaknesses } = buildHighlights(coreSuits);

  return {
    ruleVersion: RADAR_RULE_VERSION,
    totalSouls: souls.length,
    sixStar15Count: inv.mature.length,
    embryo0to14Count: inv.embryos.length,
    excludedAssistCount: inv.excludedAssistCount,
    missingRattrCount: inv.missingRattrCount,
    missingSingleAttrCount: inv.missingSingleAttrCount,
    globalAxes,
    profileTags: buildProfileTags(globalAxes, uniqueEmbCount, inv.missingRattrCount),
    strengths,
    weaknesses,
    coreSuits,
    allOwnedSuits,
  };
}

/**
 * 构建最多三套套装的雷达叠加对比数据。
 * @param report 账号御魂雷达完整报告。
 * @param suitIds 用户选中的套装编号列表（自动去重并截断为最多 3 套）。
 * @param expertMode 为真时展示全部 11 维，否则取所选套装默认有效轴的并集。
 * @returns 叠加对比结构。
 */
export function buildRadarCompareOverlay(
  report: AccountRadarReport,
  suitIds: readonly string[],
  expertMode = false,
): RadarCompareOverlay {
  const byId = new Map<string, SuitRadarReport>();
  for (const suit of [...report.coreSuits, ...report.allOwnedSuits]) {
    if (!byId.has(suit.suitId)) byId.set(suit.suitId, suit);
  }
  const uniqueIds: string[] = [];
  for (const id of suitIds) {
    if (byId.has(id) && !uniqueIds.includes(id)) {
      uniqueIds.push(id);
      if (uniqueIds.length >= 3) break;
    }
  }
  const chosenSuits = uniqueIds.map((id) => byId.get(id) as SuitRadarReport);
  const axisSet = new Set<RadarAxisId>();
  if (expertMode) {
    ALL_SINGLE_SUIT_AXES.forEach((id) => axisSet.add(id));
  } else {
    for (const suit of chosenSuits) suit.defaultAxisIds.forEach((id) => axisSet.add(id));
  }
  const axisIds = ALL_SINGLE_SUIT_AXES.filter((id) => axisSet.has(id));
  const series = chosenSuits.map((suit) => {
    const map = {} as Record<RadarAxisId, RadarAxisResult>;
    for (const axis of suit.axes) map[axis.axisId] = axis;
    return { suitId: suit.suitId, suitName: suit.suitName, axes: map };
  });
  return { suitIds: uniqueIds, axisIds, series };
}
