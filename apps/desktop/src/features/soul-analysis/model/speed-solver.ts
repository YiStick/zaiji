/** @file 板块一（一速御魂）总编排求解器：产出顶部总览与五大分组共 42 项一速组合。 */
import soulCatalog from '../../../shared/catalog/data/soul-catalog.json';
import type { SoulRecord } from '../../../shared/types/account-types';
import type { AnalyzableSoul, SoulBuckets } from './soul-buckets';
import { buildSoulBuckets } from './soul-buckets';
import { DEFAULT_SPEED_MODES, SPEED_GROUP_ITEMS } from './speed-groups';
import { computeSpeedOverview } from './speed-metrics';
import {
  buildFastestAnySlots,
  buildIncompleteSpeedResult,
  buildReadySpeedResult,
  solvePureSetSpeed,
} from './speed-solver-core';
import {
  solveFullCritOffenseItem,
  solveOtherBestSet,
  solveScatterRanks,
  solveStatModeItem,
} from './speed-solver-items';
import type {
  SpeedAnalysisReport,
  SpeedGroupCategory,
  SpeedGroupItemDef,
  SpeedSetResult,
  SpeedSolveModes,
} from './speed-types';

/** 套装编号到标准名称索引。 */
const catalogNames: Readonly<Record<string, string>> = soulCatalog;

/** 预计算的 4 号位过滤散件最快数组缓存（命中/抵抗各计算一次）。 */
interface Slot4AnyCache {
  readonly hit: ReadonlyArray<AnalyzableSoul | null>;
  readonly resist: ReadonlyArray<AnalyzableSoul | null>;
}

/** 求解单项一速监控配置。@param def 配置定义。@param buckets 分桶数据。@param modes 口径开关。@param scatters 散件缓存。@param slot4Any 4号位过滤散件最快缓存。@returns 单项结果。 */
function solveSingleItem(
  def: SpeedGroupItemDef,
  buckets: SoulBuckets,
  modes: SpeedSolveModes,
  scatters: ReadonlyArray<{ pieces: readonly AnalyzableSoul[]; soulSpeed: number } | null>,
  slot4Any: Slot4AnyCache,
): SpeedSetResult {
  if (def.kind === 'scatter' && def.scatterRank) {
    const hit = scatters[def.scatterRank - 1];
    if (!hit) {
      return buildIncompleteSpeedResult({
        id: def.id,
        label: def.label,
        category: def.category,
        suitId: null,
        note: `部分号位六星 +15 不足 ${def.scatterRank} 件`,
      });
    }
    return buildReadySpeedResult({
      id: def.id,
      label: def.label,
      category: def.category,
      suitId: null,
      resolvedSuitId: null,
      resolvedSuitName: null,
      pieces: hit.pieces,
      soulSpeed: hit.soulSpeed,
      extraStatLabel: null,
      extraStatValue: null,
      note: '散件 1~4 速组内严格独占不复用',
    });
  }
  if (def.kind === 'other_best_set') return solveOtherBestSet(buckets, def);
  if (def.kind === 'hit_scatter') {
    return solveStatModeItem({
      def,
      buckets,
      suitId: null,
      attr: 'hit',
      isThresholdMode: modes.hitMode === 'hit_150',
      precomputedAnySet: slot4Any.hit,
    });
  }
  if (def.kind === 'resist_scatter') {
    return solveStatModeItem({
      def,
      buckets,
      suitId: null,
      attr: 'resist',
      isThresholdMode: modes.resistMode === 'res_150',
      precomputedAnySet: slot4Any.resist,
    });
  }
  const suitId = def.suitId ?? '';
  if (def.category === 'hit') {
    return solveStatModeItem({
      def,
      buckets,
      suitId,
      attr: 'hit',
      isThresholdMode: modes.hitMode === 'hit_150',
      precomputedAnySet: slot4Any.hit,
    });
  }
  if (def.category === 'resist') {
    return solveStatModeItem({
      def,
      buckets,
      suitId,
      attr: 'resist',
      isThresholdMode: modes.resistMode === 'res_150',
      precomputedAnySet: slot4Any.resist,
    });
  }
  if (def.category === 'offense' && modes.offenseMode === 'full_crit') {
    return solveFullCritOffenseItem(def, buckets, modes.baseCrit ?? 0.1);
  }
  const pure = solvePureSetSpeed(buckets, suitId);
  if (!pure) {
    return buildIncompleteSpeedResult({
      id: def.id,
      label: def.label,
      category: def.category,
      suitId,
      note: '该套装六星 +15 不足四件',
    });
  }
  return buildReadySpeedResult({
    id: def.id,
    label: def.label,
    category: def.category,
    suitId,
    resolvedSuitId: suitId,
    resolvedSuitName: catalogNames[suitId] ?? def.label,
    pieces: pure.pieces,
    soulSpeed: pure.soulSpeed,
    extraStatLabel: null,
    extraStatValue: null,
    note: null,
  });
}

/**
 * 执行板块一（一速御魂）全量分析，返回顶部总览与五大分组 42 项结果。
 * @param source 快照原始御魂数组或已预分桶的 `SoulBuckets`。
 * @param partialModes 可选口径覆盖，未指定项使用默认口径。
 * @returns 板块一完整分析报告。
 */
export function analyzeSpeedSouls(
  source: readonly SoulRecord[] | SoulBuckets | null | undefined,
  partialModes?: Partial<SpeedSolveModes>,
): SpeedAnalysisReport {
  const buckets: SoulBuckets =
    source && typeof source === 'object' && 'maxSixStar' in source
      ? source
      : buildSoulBuckets(source as readonly SoulRecord[] | null | undefined);
  const modes: SpeedSolveModes = { ...DEFAULT_SPEED_MODES, ...partialModes };
  const overview = computeSpeedOverview(buckets);
  const scatters = solveScatterRanks(buckets);
  const slot4Any: Slot4AnyCache = {
    hit: buildFastestAnySlots(buckets, 'debuffEnhance'),
    resist: buildFastestAnySlots(buckets, 'debuffResist'),
  };
  const allItems = SPEED_GROUP_ITEMS.map((def) =>
    solveSingleItem(def, buckets, modes, scatters, slot4Any),
  );
  const groups: Record<SpeedGroupCategory, SpeedSetResult[]> = {
    basic: [],
    hit: [],
    resist: [],
    offense: [],
    other: [],
  };
  for (const item of allItems) groups[item.category].push(item);
  return { modes, overview, groups, allItems, diagnostics: buckets.diagnostics };
}
