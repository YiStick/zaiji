/** @file 御魂雷达胚子可达手数、高收益成品厚度统计、最弱槽位归因与潜力外圈估算。 */
import type { SoulRecord } from '../../../shared/types/account-types';
import type {
  RadarAxisId,
  RadarEmbryoCandidate,
  RadarEmbryoReachability,
  RadarSuitEcosystem,
  SingleStatKind,
} from './radar-types';
import type { ParsedRadarSoul } from './radar-metrics';
import { RADAR_REF_BASE } from './radar-config';
import { coreKeysForAxis } from './radar-metrics';
import { checkRadarEmbryoAttrs, deriveEmbryoAttrConstraints } from './upgrade-attr-rules';

/** 按强化事件规则计算 0~14 级胚子的有效腿数与强化可达手数（0~5 手，不含初始副属性）。@param item 胚子。@param keys 核心属性键。@returns 可达分析结果。 */
export function evaluateEmbryoReachability(
  item: ParsedRadarSoul,
  keys: readonly string[],
): RadarEmbryoReachability | null {
  if (!item.hitCounts) return null;
  const remainingRolls = 5 - Math.floor(item.strongLevel / 3);
  const presentKeys = Object.keys(item.hitCounts);
  let validLegs = 0;
  let currentHits = 0;
  let missingCore = 0;
  for (const key of keys) {
    if (key in item.hitCounts) {
      validLegs++;
      currentHits += Math.max(0, item.hitCounts[key] - 1);
    } else {
      missingCore++;
    }
  }
  const emptySlots = Math.max(0, 4 - presentKeys.length);
  const fillSteps = Math.min(emptySlots, remainingRolls);
  const addedCore = Math.min(fillSteps, missingCore);
  const boostSteps = remainingRolls - fillSteps;
  const finalValidLegs = validLegs + addedCore;
  const maxReachableHits = finalValidLegs > 0 ? Math.min(5, currentHits + boostSteps) : 0;
  const maxTotalEvents = finalValidLegs > 0 ? finalValidLegs + maxReachableHits : 0;
  return { validLegs, currentHits, remainingRolls, maxReachableHits, maxTotalEvents };
}

/** 扫描符合本轴方向的高潜 0~14 级胚子并按可达潜力排序。@param list 候选胚子。@param axisId 轴。@param singleKind 单维方向。@returns 高潜列表。 */
export function findAxisEmbryos(
  list: readonly ParsedRadarSoul[],
  axisId: RadarAxisId,
  singleKind: SingleStatKind,
): RadarEmbryoCandidate[] {
  const { keys, embryoTarget } = coreKeysForAxis(axisId, singleKind);
  const constraints = deriveEmbryoAttrConstraints(keys);
  const isSpeedAxis = axisId === 'speed' || axisId === 'spd_hit' || axisId === 'spd_res';
  const result: RadarEmbryoCandidate[] = [];
  for (const item of list) {
    const labels = checkRadarEmbryoAttrs(
      item.soul,
      item.position,
      item.mainAttrKey,
      item.isBoss,
      constraints,
    );
    if (!labels) continue;
    const reach = evaluateEmbryoReachability(item, keys);
    if (!reach || reach.validLegs === 0 || reach.maxTotalEvents < embryoTarget) continue;
    const legLabel =
      item.strongLevel < 3 ? `初始 ${reach.validLegs} 有效腿` : `${reach.validLegs} 有效腿`;
    const summary = isSpeedAxis
      ? `副速 ${item.subSpeed.toFixed(2)} · 强化 ${reach.currentHits}/5 手（剩 ${reach.remainingRolls} 次）`
      : `${legLabel} · 强化 ${reach.currentHits}/5 手（最多可中 ${reach.maxReachableHits} 手）`;
    result.push({
      uid: item.uid,
      suitId: item.suitId,
      suitName: item.suitName,
      position: item.position,
      strongLevel: item.strongLevel,
      validLegs: reach.validLegs,
      remainingRolls: reach.remainingRolls,
      currentHits: reach.currentHits,
      maxReachableHits: reach.maxReachableHits,
      targetAxis: axisId,
      keyAttrSummary: summary,
      ...labels,
      soul: item.soul,
    });
  }
  result.sort(
    (a, b) =>
      b.validLegs + b.maxReachableHits - (a.validLegs + a.maxReachableHits) ||
      b.maxReachableHits - a.maxReachableHits ||
      b.currentHits - a.currentHits ||
      b.remainingRolls - a.remainingRolls,
  );
  return result.slice(0, 8);
}

/** 计算攻/防/生与暴击爆伤的综合槽位贡献。 */
function critBlend(item: ParsedRadarSoul, rate: number, flat: number, base: number): number {
  return rate * 100 + (flat / base) * 100 + item.crit * 120 + item.critDamage * 100;
}

/** 计算单件御魂在指定轴上的公平槽位贡献，用于定位最拖后腿槽位。@param item 御魂。@param axisId 轴。@param singleKind 单维。@returns 贡献值。 */
function slotContribution(
  item: ParsedRadarSoul,
  axisId: RadarAxisId,
  singleKind: SingleStatKind,
): number {
  if (axisId === 'speed' || axisId === 'spd_hit' || axisId === 'spd_res') return item.subSpeed;
  if (axisId === 'atk_cdmg' || axisId === 'spd_atk_crit') {
    return critBlend(item, item.attackRate, item.attack, RADAR_REF_BASE.attack);
  }
  if (axisId === 'def_cdmg') {
    return critBlend(item, item.defenseRate, item.defense, RADAR_REF_BASE.defense);
  }
  if (axisId === 'hp_cdmg') return critBlend(item, item.hpRate, item.hp, RADAR_REF_BASE.hp);
  if (axisId === 'pure_atk') return item.attackRate * RADAR_REF_BASE.attack + item.attack;
  if (axisId === 'pure_cdmg') return item.critDamage;
  if (singleKind === 'effectHit') return item.effectHit;
  if (singleKind === 'effectResist') return item.effectResist;
  if (singleKind === 'defense') return item.defenseRate * RADAR_REF_BASE.defense + item.defense;
  return item.hpRate * RADAR_REF_BASE.hp + item.hp;
}

/** 评估单套六件中最拖后腿的槽位（1~6），二号位极速按副速度公平比较。@param pieces 六件。@param axisId 轴。@param singleKind 单维。@returns 最弱号位。 */
export function findWeakestSlot(
  pieces: readonly ParsedRadarSoul[],
  axisId: RadarAxisId,
  singleKind: SingleStatKind,
): number | null {
  if (pieces.length === 0) return null;
  let weakSlot = pieces[0].position;
  let minMetric = Number.POSITIVE_INFINITY;
  for (const item of pieces) {
    const metric = slotContribution(item, axisId, singleKind);
    if (metric < minMetric) {
      minMetric = metric;
      weakSlot = item.position;
    }
  }
  return weakSlot;
}

/** 各生态用于核算成品厚度的高收益轴集合。 */
const THICKNESS_AXES: Readonly<Record<RadarSuitEcosystem, readonly RadarAxisId[]>> = {
  output: ['atk_cdmg', 'spd_atk_crit', 'speed'],
  speed_support: ['speed', 'spd_hit', 'spd_res', 'pure_cdmg'],
  control: ['speed', 'spd_hit', 'single_stat'],
  counter_defense: ['speed', 'spd_res', 'def_cdmg', 'hp_cdmg', 'single_stat'],
};

/** 按套装生态统计高收益件数（用于成品厚度轴与全局高收益厚度）。@param list 同套装六星+15件。@param eco 生态。@param singleKind 单维。@returns 高分件数与代表件。 */
export function countSuitHighScorePieces(
  list: readonly ParsedRadarSoul[],
  eco: RadarSuitEcosystem,
  singleKind: SingleStatKind,
): { highScoreCount: number; validRattrCount: number; topPieces: SoulRecord[] } {
  const axesToCheck = THICKNESS_AXES[eco];
  let validRattrCount = 0;
  const ranked: Array<{ score: number; soul: SoulRecord }> = [];
  for (const item of list) {
    if (!item.hitCounts) continue;
    validRattrCount++;
    let bestMargin = -1;
    let bestHits = 0;
    for (const axis of axesToCheck) {
      const { keys, highThreshold } = coreKeysForAxis(axis, singleKind);
      let hits = 0;
      for (const key of keys) hits += item.hitCounts[key] ?? 0;
      if (hits >= highThreshold && hits - highThreshold >= bestMargin) {
        bestMargin = hits - highThreshold;
        bestHits = hits;
      }
    }
    if (bestMargin >= 0) ranked.push({ score: bestHits, soul: item.soul });
  }
  ranked.sort((a, b) => b.score - a.score);
  return {
    highScoreCount: ranked.length,
    validRattrCount,
    topPieces: ranked.slice(0, 6).map((entry) => entry.soul),
  };
}

/** 根据胚子列表估算虚线潜力外圈刻度，严格不低于当前实线刻度。@param currentScore 当前刻度。@param embryos 高潜胚子。@param weakestSlot 最弱槽位。@returns 潜力刻度与增量。 */
export function calcPotentialScore(
  currentScore: number | null,
  embryos: readonly RadarEmbryoCandidate[],
  weakestSlot: number | null,
): { potentialScore: number | null; potentialDelta: number } {
  if (currentScore === null) return { potentialScore: null, potentialDelta: 0 };
  if (embryos.length === 0) return { potentialScore: currentScore, potentialDelta: 0 };
  let boost = Math.min(8, embryos.length * 1.8);
  if (weakestSlot !== null && embryos.some((entry) => entry.position === weakestSlot)) {
    boost += 4.5;
  }
  const headroom = Math.max(0, 108 - currentScore);
  const delta = Math.round(Math.min(boost, headroom * 0.55) * 10) / 10;
  return { potentialScore: Math.round((currentScore + delta) * 10) / 10, potentialDelta: delta };
}
