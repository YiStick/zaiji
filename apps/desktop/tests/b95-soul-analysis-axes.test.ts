/** @file 覆盖御魂分析雷达单套装单维轴、胚子可达/最弱槽位与一速核心解析边界。 */
import { describe, expect, it } from 'vitest';
import {
  calcPotentialScore,
  evaluateEmbryoReachability,
  findWeakestSlot,
} from '../src/features/soul-analysis/model/radar-embryo';
import type { ParsedRadarSoul } from '../src/features/soul-analysis/model/radar-metrics';
import { solveRegularAxis } from '../src/features/soul-analysis/model/radar-suit-axis';
import { buildSoulBuckets } from '../src/features/soul-analysis/model/soul-buckets';
import {
  buildFastestAnySlots,
  buildReadySpeedResult,
  solvePureSetSpeed,
  solveScatterFilteredSpeed,
} from '../src/features/soul-analysis/model/speed-solver-core';
import type { SoulRecord } from '../src/shared/types/account-types';

/** 构造雷达单轴解析御魂样本。 */
function radarSoul(pos: number, suitId = '300030'): ParsedRadarSoul {
  return {
    uid: `r-${pos}`,
    suitId,
    suitName: '破势',
    position: pos,
    star: 6,
    strongLevel: 15,
    isBoss: false,
    mainAttrKey: 'attackAdditionVal',
    attack: 486,
    attackRate: 0.2,
    hp: 2000,
    hpRate: 0.2,
    defense: 100,
    defenseRate: 0.2,
    speed: 10,
    subSpeed: 10,
    crit: 0.15,
    critDamage: 0.2,
    effectHit: 0.25,
    effectResist: 0.3,
    hitCounts: null,
    soul: {
      uid: `r-${pos}`,
      equipId: (10 + pos) * 10000 + 6,
      suitId: Number(suitId),
    } as SoulRecord,
  };
}

describe('soul-analysis 雷达单轴、胚子最弱槽位与一速核心边界', () => {
  it('radar-suit-axis、radar-embryo 与 speed-solver-core 覆盖全单维轴、空件与无预计算过滤', () => {
    const emptySlots = Array.from({ length: 6 }, () => [] as ParsedRadarSoul[]);
    const sixSlots = [1, 2, 3, 4, 5, 6].map((p) => [radarSoul(p)]);
    const bySuit = new Map([['300030', sixSlots]]);
    expect(
      solveRegularAxis('single_stat', '破势', 'effectHit', sixSlots, sixSlots, bySuit),
    ).not.toBeNull();
    expect(
      solveRegularAxis('single_stat', '破势', 'effectResist', sixSlots, sixSlots, bySuit),
    ).not.toBeNull();
    expect(
      solveRegularAxis('single_stat', '破势', 'defense', emptySlots, emptySlots, new Map()),
    ).toBeNull();
    expect(
      solveRegularAxis('single_stat', '破势', 'hp', emptySlots, emptySlots, new Map()),
    ).toBeNull();
    expect(
      solveRegularAxis('pure_atk', '破势', 'hp', emptySlots, emptySlots, new Map()),
    ).toBeNull();
    expect(
      solveRegularAxis('pure_cdmg', '破势', 'hp', emptySlots, emptySlots, new Map()),
    ).toBeNull();

    const r1 = radarSoul(1);
    expect(evaluateEmbryoReachability(r1, ['speedAdditionVal'])).toBeNull();
    expect(findWeakestSlot([], 'single_stat', 'effectHit')).toBeNull();
    expect(findWeakestSlot([r1], 'single_stat', 'effectHit')).toBe(1);
    expect(findWeakestSlot([r1], 'single_stat', 'effectResist')).toBe(1);
    expect(calcPotentialScore(null, [], 1)).toEqual({ potentialScore: null, potentialDelta: 0 });

    const souls = [1, 2, 3, 4, 5, 6].map(
      (pos) =>
        ({
          uid: `sp-${pos}`,
          equipId: (10 + pos) * 10000 + 6,
          suitId: 300030,
          strongLevel: 15,
          baseAttrs: { [pos === 4 ? 'debuffEnhance' : 'attackAdditionVal']: 0.55 },
          randomAttrs: { speedAdditionVal: 12 },
        }) as SoulRecord,
    );
    const buckets = buildSoulBuckets(souls);
    expect(buildFastestAnySlots(buckets)).toBe(buckets.fastestBySlot);
    expect(solvePureSetSpeed(buckets, '300030', (i) => i.speedTotal > 0)).not.toBeNull();
    expect(solveScatterFilteredSpeed(buckets, (i) => i.speedTotal > 0)).not.toBeNull();
    expect(
      buildReadySpeedResult({
        id: 'empty',
        label: '空',
        category: 'basic',
        suitId: null,
        resolvedSuitId: null,
        resolvedSuitName: null,
        pieces: [],
        soulSpeed: 0,
        extraStatLabel: null,
        extraStatValue: null,
        note: null,
      }).weakestSlot,
    ).toBeNull();
  });
});
