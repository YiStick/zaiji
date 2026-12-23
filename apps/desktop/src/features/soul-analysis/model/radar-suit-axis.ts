/** @file 单套装单轴求解分发与顶点构造辅助，统一正常态与异常态对象构建。 */
import type { SoulRecord } from '../../../shared/types/account-types';
import type {
  RadarAnchors,
  RadarAxisId,
  RadarAxisResult,
  RadarAxisStatus,
  RadarEmbryoCandidate,
  SingleStatKind,
} from './radar-types';
import type { ParsedRadarSoul } from './radar-metrics';
import { RADAR_REF_BASE } from './radar-config';
import { coreKeysForAxis, normalizeByAnchors } from './radar-metrics';
import { calcPotentialScore } from './radar-embryo';
import { solveLinearForSuit } from './radar-linear';
import { solveProductForSuit } from './radar-product';

/** 单套装轴通用元信息参数。 */
export interface AxisMeta {
  /** 轴标识与展示名称。 */
  axisId: RadarAxisId;
  label: string;
  /** 是否属于默认动态有效轴。 */
  enabledByDefault: boolean;
  /** 公开基准锚点。 */
  anchors: RadarAnchors;
  /** 最弱槽位、高分件数与高潜胚子。 */
  weakestSlot: number | null;
  highScoreCount: number;
  embryos: RadarEmbryoCandidate[];
}

/** 构造异常态（未成套或资料不足）的雷达顶点对象。@param meta 元信息。@param status 状态。@param statusReason 原因。@returns 顶点结果。 */
export function buildUnavailableAxis(
  meta: AxisMeta,
  status: RadarAxisStatus,
  statusReason: string,
): RadarAxisResult {
  return {
    ...meta,
    status,
    statusReason,
    rawValue: null,
    unit: meta.anchors.unit,
    score: null,
    potentialScore: null,
    potentialDelta: 0,
    tier: 'na',
    exceededTop: false,
    pieces: [],
  };
}

/** 构造正常态雷达顶点对象，统一完成锚点归一化与胚子潜力外圈计算。@param meta 元信息。@param rawValue 原始值。@param pieces 代表件。@returns 顶点结果。 */
export function buildOkAxis(
  meta: AxisMeta,
  rawValue: number,
  pieces: SoulRecord[],
): RadarAxisResult {
  const norm = normalizeByAnchors(rawValue, meta.anchors);
  const pot = calcPotentialScore(norm.score, meta.embryos, meta.weakestSlot);
  return {
    ...meta,
    status: 'ok',
    rawValue,
    unit: meta.anchors.unit,
    score: norm.score,
    potentialScore: pot.potentialScore,
    potentialDelta: pot.potentialDelta,
    tier: norm.tier,
    exceededTop: norm.exceededTop,
    pieces,
  };
}

/** 求解单套装单维特化轴的精确最终面板值。 */
function solveSingleStatAxis(
  kind: SingleStatKind,
  suitSlots: readonly ParsedRadarSoul[][],
  globalSlots: readonly ParsedRadarSoul[][],
  bySuit: ReadonlyMap<string, ParsedRadarSoul[][]>,
): { value: number; pieces: ParsedRadarSoul[] } | null {
  if (kind === 'effectHit') {
    return solveLinearForSuit(
      suitSlots,
      globalSlots,
      bySuit,
      (i) => i.effectHit * 100,
      'effectHit',
      100,
    );
  }
  if (kind === 'effectResist') {
    return solveLinearForSuit(
      suitSlots,
      globalSlots,
      bySuit,
      (i) => i.effectResist * 100,
      'effectResist',
      100,
    );
  }
  if (kind === 'defense') {
    const res = solveLinearForSuit(
      suitSlots,
      globalSlots,
      bySuit,
      (i) => i.defenseRate * RADAR_REF_BASE.defense + i.defense,
      'defenseRate',
      RADAR_REF_BASE.defense,
    );
    return res ? { value: RADAR_REF_BASE.defense + res.value, pieces: res.pieces } : null;
  }
  const res = solveLinearForSuit(
    suitSlots,
    globalSlots,
    bySuit,
    (i) => i.hpRate * RADAR_REF_BASE.hp + i.hp,
    'hpRate',
    RADAR_REF_BASE.hp,
  );
  return res ? { value: RADAR_REF_BASE.hp + res.value, pieces: res.pieces } : null;
}

/** 求解非厚度类常规轴。 */
export function solveRegularAxis(
  axisId: Exclude<RadarAxisId, 'thickness'>,
  suitName: string,
  singleStatKind: SingleStatKind,
  suitSlots: readonly ParsedRadarSoul[][],
  globalSlots: readonly ParsedRadarSoul[][],
  bySuit: ReadonlyMap<string, ParsedRadarSoul[][]>,
): { value: number; pieces: ParsedRadarSoul[] } | null {
  if (axisId === 'speed')
    return solveLinearForSuit(suitSlots, globalSlots, bySuit, (i) => i.speed, null, 0);
  if (axisId === 'spd_hit') {
    return solveLinearForSuit(
      suitSlots,
      globalSlots,
      bySuit,
      (i) => i.speed,
      null,
      0,
      'debuffEnhance',
    );
  }
  if (axisId === 'spd_res') {
    return solveLinearForSuit(
      suitSlots,
      globalSlots,
      bySuit,
      (i) => i.speed,
      null,
      0,
      'debuffResist',
    );
  }
  if (axisId === 'pure_atk') {
    const res = solveLinearForSuit(
      suitSlots,
      globalSlots,
      bySuit,
      (i) => i.attackRate * RADAR_REF_BASE.attack + i.attack,
      'attackRate',
      RADAR_REF_BASE.attack,
    );
    return res ? { value: RADAR_REF_BASE.attack + res.value, pieces: res.pieces } : null;
  }
  if (axisId === 'pure_cdmg') {
    const res = solveLinearForSuit(
      suitSlots,
      globalSlots,
      bySuit,
      (i) => i.critDamage * 100,
      'critDamage',
      100,
    );
    return res ? { value: 150 + res.value, pieces: res.pieces } : null;
  }
  if (axisId === 'single_stat')
    return solveSingleStatAxis(singleStatKind, suitSlots, globalSlots, bySuit);
  return solveProductForSuit(suitName, suitSlots, globalSlots, axisId);
}

/** 统计单套装中在指定轴方向达到高分线的成品件数。 */
export function countAxisHighPieces(
  flatMature: readonly ParsedRadarSoul[],
  axisId: RadarAxisId,
  singleKind: SingleStatKind,
): number {
  const { keys, highThreshold } = coreKeysForAxis(axisId, singleKind);
  let count = 0;
  for (const item of flatMature) {
    if (!item.hitCounts) continue;
    let hits = 0;
    for (const key of keys) hits += item.hitCounts[key] ?? 0;
    if (hits >= highThreshold) count++;
  }
  return count;
}
