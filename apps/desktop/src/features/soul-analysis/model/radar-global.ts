/** @file 账号全局八维雷达构建：聚合散件极限、功能套一速、PVE输出、防御特化与成品/胚子厚度。 */
import type {
  GlobalRadarAxisResult,
  RadarAxisId,
  RadarAxisResult,
  SuitRadarReport,
} from './radar-types';
import type { ParsedRadarSoul, PreparedRadarInventory } from './radar-metrics';
import type { GlobalBase } from './radar-highlights';
import { GLOBAL_RADAR_AXES, RADAR_REF_BASE } from './radar-config';
import { findAxisEmbryos, findWeakestSlot } from './radar-embryo';
import { solveGlobalScatter } from './radar-linear';
import { okGlobal, unavailableGlobal } from './radar-highlights';

/** 提取单生态下核心套装最优轴记录。 */
function pickBestCoreAxis(
  coreSuits: readonly SuitRadarReport[],
  ecosystem: 'speed_support' | 'output',
  axisId: RadarAxisId,
): { suit: SuitRadarReport; axis: RadarAxisResult } | null {
  let best: { suit: SuitRadarReport; axis: RadarAxisResult } | null = null;
  for (const suit of coreSuits) {
    if (suit.ecosystem !== ecosystem) continue;
    const ax = suit.axes.find((a) => a.axisId === axisId);
    if (ax?.status === 'ok' && ax.rawValue !== null) {
      if (!best || ax.rawValue > (best.axis.rawValue ?? -1)) best = { suit, axis: ax };
    }
  }
  return best;
}

/** 构建账号全局八维雷达与高潜胚子计数。 */
export function buildGlobalRadarAxes(
  inv: PreparedRadarInventory,
  globalBySlot: readonly ParsedRadarSoul[][],
  bySuit: ReadonlyMap<string, ParsedRadarSoul[][]>,
  coreSuits: readonly SuitRadarReport[],
  allOwnedSuits: readonly SuitRadarReport[],
): { globalAxes: GlobalRadarAxisResult[]; uniqueEmbCount: number } {
  const rawSpd = solveGlobalScatter(globalBySlot, bySuit, (i) => i.speed, null, 0);
  const hitSpd = solveGlobalScatter(globalBySlot, bySuit, (i) => i.speed, null, 0, 'debuffEnhance');
  const resSpd = solveGlobalScatter(globalBySlot, bySuit, (i) => i.speed, null, 0, 'debuffResist');
  let ctrlBest = hitSpd ?? resSpd;
  if (hitSpd && resSpd) ctrlBest = hitSpd.value >= resSpd.value ? hitSpd : resSpd;
  const defBest = solveGlobalScatter(
    globalBySlot,
    bySuit,
    (i) => i.defenseRate * RADAR_REF_BASE.defense + i.defense,
    'defenseRate',
    RADAR_REF_BASE.defense,
  );
  const cdmgBest = solveGlobalScatter(
    globalBySlot,
    bySuit,
    (i) => i.critDamage * 100,
    'critDamage',
    100,
  );
  const bestSetSpd = pickBestCoreAxis(coreSuits, 'speed_support', 'speed');
  const bestPveOut = pickBestCoreAxis(coreSuits, 'output', 'atk_cdmg');

  let totalHighScore = 0;
  let totalValidRattr = 0;
  for (const suit of allOwnedSuits) {
    const ax = suit.axes.find((a) => a.axisId === 'thickness');
    if (ax && ax.status === 'ok') {
      totalHighScore += ax.highScoreCount;
      totalValidRattr += suit.totalSixStar15 - suit.missingRattrCount;
    }
  }
  const spdEmb = findAxisEmbryos(inv.embryos, 'speed', 'hp');
  const outEmb = findAxisEmbryos(inv.embryos, 'atk_cdmg', 'hp');
  const uniqueEmbCount = new Set([...spdEmb, ...outEmb].map((e) => e.uid)).size;

  const globalAxes = GLOBAL_RADAR_AXES.map(({ id, label, anchors }) => {
    const base: GlobalBase = {
      axisId: id,
      label,
      anchors,
      anchorSuitId: null,
      anchorSuitName: '全库散件',
      embryos: [],
    };
    if (id === 'raw_speed') {
      const b = { ...base, embryos: spdEmb };
      if (!rawSpd) return unavailableGlobal(b, 'unformed', '未集齐六个号位六星+15御魂');
      return okGlobal(
        b,
        rawSpd.value,
        findWeakestSlot(rawSpd.pieces, 'speed', 'hp'),
        rawSpd.pieces.map((p) => p.soul),
        true,
      );
    }
    if (id === 'set_speed' || id === 'pve_output') {
      const pick = id === 'set_speed' ? bestSetSpd : bestPveOut;
      const emb = id === 'set_speed' ? spdEmb : outEmb;
      if (!pick || pick.axis.rawValue === null) {
        return unavailableGlobal(
          { ...base, anchorSuitName: null, embryos: emb },
          'unformed',
          '核心套装均未成型',
        );
      }
      const b: GlobalBase = {
        ...base,
        anchorSuitId: pick.suit.suitId,
        anchorSuitName: pick.suit.suitName,
        embryos: pick.axis.embryos,
      };
      return okGlobal(b, pick.axis.rawValue, pick.axis.weakestSlot, pick.axis.pieces, true);
    }
    if (id === 'def_hp_spec') {
      if (!defBest) return unavailableGlobal(base, 'unformed', '未集齐六号位防御配装');
      return okGlobal(
        base,
        RADAR_REF_BASE.defense + defBest.value,
        findWeakestSlot(defBest.pieces, 'single_stat', 'defense'),
        defBest.pieces.map((p) => p.soul),
        false,
      );
    }
    if (id === 'control_res') {
      if (!ctrlBest) return unavailableGlobal(base, 'unformed', '缺少 4 号位主命中/抵抗满级御魂');
      return okGlobal(
        base,
        ctrlBest.value,
        findWeakestSlot(ctrlBest.pieces, 'spd_hit', 'effectHit'),
        ctrlBest.pieces.map((p) => p.soul),
        false,
      );
    }
    if (id === 'pure_support') {
      if (!cdmgBest) return unavailableGlobal(base, 'unformed', '未集齐六号位纯爆伤配装');
      return okGlobal(
        base,
        150 + cdmgBest.value,
        findWeakestSlot(cdmgBest.pieces, 'pure_cdmg', 'hp'),
        cdmgBest.pieces.map((p) => p.soul),
        false,
      );
    }
    if (id === 'high_score_depth') {
      const b = { ...base, anchorSuitName: '全库成品', embryos: outEmb };
      if (inv.mature.length > 0 && totalValidRattr === 0) {
        return unavailableGlobal(
          { ...b, embryos: [] },
          'insufficient',
          '满级御魂全部缺失强化记录(rattr)',
        );
      }
      return okGlobal(b, totalHighScore, null, [], true);
    }
    const embBase = {
      ...base,
      anchorSuitName: '全库胚子',
      embryos: [...spdEmb, ...outEmb].slice(0, 8),
    };
    return okGlobal(embBase, uniqueEmbCount, null, [], false);
  });
  return { globalAxes, uniqueEmbCount };
}
