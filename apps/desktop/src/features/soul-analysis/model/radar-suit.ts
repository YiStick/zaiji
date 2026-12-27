/** @file 单套装十一维雷达报告构建：聚合套装完整度、厚度轴与各常规轴求值结果。 */
import type { SoulRecord } from '../../../shared/types/account-types';
import type { RadarAxisResult, SuitRadarReport } from './radar-types';
import type { ParsedRadarSoul } from './radar-metrics';
import { suitNameOf } from '../../../shared/catalog/soul-suit-index';
import {
  ALL_SINGLE_SUIT_AXES,
  ECOSYSTEM_DEFAULT_AXES,
  SINGLE_STAT_CONFIG,
  SINGLE_SUIT_ANCHORS,
  SINGLE_SUIT_AXIS_LABELS,
  resolveSingleStatKind,
  resolveSuitEcosystem,
} from './radar-config';
import { countSuitHighScorePieces, findAxisEmbryos, findWeakestSlot } from './radar-embryo';
import {
  buildOkAxis,
  buildUnavailableAxis,
  countAxisHighPieces,
  solveRegularAxis,
} from './radar-suit-axis';

/** 外部缓存单套装提示。 */
export interface SuitPveHint {
  /** 已算满暴攻×爆伤面板。 */
  atkCdmg?: number;
  /** 已算满暴防×爆伤面板。 */
  defCdmg?: number;
  /** 对应六件配装。 */
  pieces?: SoulRecord[];
}

/**
 * 将外部 PVE 缓存中的原始御魂引用回绑为雷达预处理条目。
 * @param hintPieces 缓存中的六件御魂列表。
 * @param globalSlots 全库 6 槽位预处理御魂桶。
 * @returns 匹配到的雷达预处理条目数组。
 */
function resolveHintParsedPieces(
  hintPieces: readonly SoulRecord[] | undefined,
  globalSlots: readonly ParsedRadarSoul[][],
): ParsedRadarSoul[] {
  if (!hintPieces || hintPieces.length === 0) return [];
  const flat = globalSlots.flat();
  const matched: ParsedRadarSoul[] = [];
  for (const raw of hintPieces) {
    const rawUid = raw.uid != null ? String(raw.uid) : '';
    const hit = flat.find((item) => item.soul === raw || (rawUid !== '' && item.uid === rawUid));
    if (hit) matched.push(hit);
  }
  return matched;
}

/**
 * 计算单个套装的完整十一维雷达报告。
 * @param suitId 套装编号。
 * @param suitSlots 当前套装的 6 槽位六星 +15 成品桶。
 * @param globalSlots 全库 6 槽位六星 +15 成品桶。
 * @param bySuit 全库按套装分组的 6 槽位成品桶。
 * @param suitEmbryos 当前套装的 0~14 级胚子列表。
 * @param pveHint 可选外部 PVE 已算满暴面板缓存。
 * @returns 单套装十一维雷达报告。
 */
export function analyzeSingleSuit(
  suitId: string,
  suitSlots: readonly ParsedRadarSoul[][],
  globalSlots: readonly ParsedRadarSoul[][],
  bySuit: ReadonlyMap<string, ParsedRadarSoul[][]>,
  suitEmbryos: readonly ParsedRadarSoul[],
  pveHint?: SuitPveHint,
): SuitRadarReport {
  const suitName = suitNameOf(suitId, `套装${suitId}`);
  const ecosystem = resolveSuitEcosystem(suitName);
  const singleStatKind = resolveSingleStatKind(suitName);
  const defaultAxisIds = [...ECOSYSTEM_DEFAULT_AXES[ecosystem]];
  const defaultSet = new Set(defaultAxisIds);
  const flatMature = suitSlots.flat();
  const missingSlots: number[] = [];
  let nonEmptySlots = 0;
  let minSlotCount = Number.POSITIVE_INFINITY;
  for (let idx = 0; idx < 6; idx++) {
    if (suitSlots[idx].length === 0) missingSlots.push(idx + 1);
    else nonEmptySlots++;
    if (suitSlots[idx].length < minSlotCount) minSlotCount = suitSlots[idx].length;
  }
  const formed = nonEmptySlots >= 4;
  const missingRattrCount = flatMature.filter((item) => !item.hitCounts).length;
  const thickStats = countSuitHighScorePieces(flatMature, ecosystem, singleStatKind);
  const firstMissing = missingSlots[0] ?? null;

  const axes: RadarAxisResult[] = ALL_SINGLE_SUIT_AXES.map((axisId) => {
    const enabledByDefault = defaultSet.has(axisId);
    const anchors =
      axisId === 'single_stat'
        ? SINGLE_STAT_CONFIG[singleStatKind].anchors
        : SINGLE_SUIT_ANCHORS[axisId];
    const label =
      axisId === 'single_stat'
        ? SINGLE_STAT_CONFIG[singleStatKind].label
        : SINGLE_SUIT_AXIS_LABELS[axisId];
    const embryos = findAxisEmbryos(suitEmbryos, axisId, singleStatKind);

    if (axisId === 'thickness') {
      const baseMeta = {
        axisId,
        label,
        enabledByDefault,
        anchors,
        weakestSlot: firstMissing,
        highScoreCount: thickStats.highScoreCount,
        embryos,
      };
      if (flatMature.length === 0) {
        return buildUnavailableAxis(
          { ...baseMeta, highScoreCount: 0 },
          'unformed',
          '暂无六星+15成品',
        );
      }
      if (thickStats.validRattrCount === 0) {
        return buildUnavailableAxis(
          { ...baseMeta, weakestSlot: null, highScoreCount: 0 },
          'insufficient',
          '缺失有效强化记录(rattr)，需重新读取',
        );
      }
      const indepSets = formed && Number.isFinite(minSlotCount) ? minSlotCount : 0;
      return buildOkAxis(baseMeta, thickStats.highScoreCount + indepSets * 4, thickStats.topPieces);
    }

    const highScoreCount = countAxisHighPieces(flatMature, axisId, singleStatKind);
    const meta = {
      axisId,
      label,
      enabledByDefault,
      anchors,
      weakestSlot: firstMissing,
      highScoreCount,
      embryos,
    };
    if (!formed) {
      return buildUnavailableAxis(meta, 'unformed', `仅持有 ${nonEmptySlots} 个号位，未满 4 件套`);
    }
    if (axisId === 'atk_cdmg' && pveHint?.atkCdmg !== undefined) {
      const hintParsed = resolveHintParsedPieces(pveHint.pieces, globalSlots);
      const weakestSlot =
        hintParsed.length > 0 ? findWeakestSlot(hintParsed, axisId, singleStatKind) : firstMissing;
      return buildOkAxis({ ...meta, weakestSlot }, pveHint.atkCdmg, pveHint.pieces ?? []);
    }
    if (axisId === 'def_cdmg' && pveHint?.defCdmg !== undefined) {
      const hintParsed = resolveHintParsedPieces(pveHint.pieces, globalSlots);
      const weakestSlot =
        hintParsed.length > 0 ? findWeakestSlot(hintParsed, axisId, singleStatKind) : firstMissing;
      return buildOkAxis({ ...meta, weakestSlot }, pveHint.defCdmg, pveHint.pieces ?? []);
    }
    const solved = solveRegularAxis(
      axisId,
      suitName,
      singleStatKind,
      suitSlots,
      globalSlots,
      bySuit,
    );
    if (!solved) {
      return buildUnavailableAxis(meta, 'unformed', '当前条件下无可行六件配装');
    }
    const weakestSlot = findWeakestSlot(solved.pieces, axisId, singleStatKind);
    return buildOkAxis(
      { ...meta, weakestSlot },
      solved.value,
      solved.pieces.map((p) => p.soul),
    );
  });

  const validScores = axes
    .filter((axis) => axis.enabledByDefault && axis.status === 'ok' && axis.score !== null)
    .map((axis) => axis.score as number);
  const overallProgress =
    validScores.length > 0
      ? Math.round((validScores.reduce((a, b) => a + b, 0) / validScores.length) * 10) / 10
      : null;
  return {
    suitId,
    suitName,
    ecosystem,
    singleStatKind,
    totalSixStar15: flatMature.length,
    embryoCount: suitEmbryos.length,
    formed,
    missingSlots,
    missingRattrCount,
    axes,
    defaultAxisIds,
    overallProgress,
  };
}
