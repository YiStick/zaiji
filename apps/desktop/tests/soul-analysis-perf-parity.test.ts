/** @file 验证御魂分析公共分桶复用等价性（PVE/传家宝/雷达）、内存缓存淘汰与公共展示辅助。 */
import { describe, expect, it } from 'vitest';
import type { SoulRecord } from '../src/shared/types/account-types';
import {
  buildRadarInspectPayload,
  formatSignedSpeed,
  stampClassName,
} from '../src/features/soul-analysis/components/analysis-format';
import {
  computeRadarGeometry,
  labelAnchor,
} from '../src/features/soul-analysis/components/radar-chart-geometry';
import {
  buildPveSoulIndex,
  buildPveSoulIndexFromBuckets,
  isEffectiveBossInnate,
} from '../src/features/soul-analysis/model/pve-bucket';
import { analyzePveHeirlooms } from '../src/features/soul-analysis/model/pve-heirloom';
import {
  prepareRadarInventory,
  prepareRadarInventoryFromBuckets,
} from '../src/features/soul-analysis/model/radar-metrics';
import { analyzeAccountRadar } from '../src/features/soul-analysis/model/radar-solver';
import { buildSoulBuckets } from '../src/features/soul-analysis/model/soul-buckets';
import { DEFAULT_SPEED_MODES } from '../src/features/soul-analysis/model/speed-groups';
import {
  clearFullAnalysisCache,
  readFullAnalysisCache,
  writeFullAnalysisCache,
} from '../src/features/soul-analysis/services/full-analysis-cache';
import { fullAnalysisCacheVersion } from '../src/features/soul-analysis/services/full-analysis-types';
import type { FullSoulAnalysisSnapshot } from '../src/features/soul-analysis/services/full-analysis-types';
import { makeSoul } from './soul-analysis-speed-fixtures';

/** 4 腿 +15 全命中有效输出词条的强化事件样本。 */
const DPS_ROLLS: [string, number][] = [
  ['attackAdditionRate', 0.03],
  ['critRateAdditionVal', 0.03],
  ['critPowerAdditionVal', 0.04],
  ['speedAdditionVal', 2.8],
  ['attackAdditionRate', 0.025],
  ['attackAdditionRate', 0.025],
  ['critRateAdditionVal', 0.025],
  ['critRateAdditionVal', 0.025],
  ['critPowerAdditionVal', 0.04],
];

/** 4 腿输出副属性字典。 */
const DPS_RANDOM_ATTRS: Record<string, number> = {
  attackAdditionRate: 0.08,
  critRateAdditionVal: 0.08,
  critPowerAdditionVal: 0.08,
  speedAdditionVal: 8.5,
};

/** 构造最小合法全板块快照，用于内存降级 LRU 淘汰验证。 */
function makeMinimalSnapshot(accountKey: string, computedAt: number): FullSoulAnalysisSnapshot {
  return {
    version: fullAnalysisCacheVersion,
    accountKey,
    capturedAt: '2026-11-29T00:00:00Z',
    optionsSignature: 'sig',
    computedAt,
    totalElapsedMs: 10,
    speedModes: DEFAULT_SPEED_MODES,
    matrixOptions: {} as FullSoulAnalysisSnapshot['matrixOptions'],
    assistOptions: {} as FullSoulAnalysisSnapshot['assistOptions'],
    dataHealth: {} as FullSoulAnalysisSnapshot['dataHealth'],
    speedReport: {} as FullSoulAnalysisSnapshot['speedReport'],
    pveResult: {} as FullSoulAnalysisSnapshot['pveResult'],
    radarReport: {} as FullSoulAnalysisSnapshot['radarReport'],
    globalUpgradeBuckets: { speed: [], pve: [], multiValid: [] },
    globalUpgradeItems: [],
  };
}

describe('公共分桶复用等价性与辅助边界验证', () => {
  it('buildPveSoulIndexFromBuckets 与原始 buildPveSoulIndex 结果完全一致', () => {
    const souls: SoulRecord[] = [
      makeSoul('k1', '300048', 1, { randomAttrs: DPS_RANDOM_ATTRS, rolls: DPS_ROLLS }),
      makeSoul('b-ok', '300052', 2, {
        singleAttr: 1,
        randomAttrs: DPS_RANDOM_ATTRS,
        rolls: DPS_ROLLS,
      }),
      makeSoul('b-miss', '300052', 3, { randomAttrs: DPS_RANDOM_ATTRS, rolls: DPS_ROLLS }),
      makeSoul('emb', '300048', 4, { level: 6 }),
      makeSoul('low', '300048', 5, { star: 5 }),
    ];
    const buckets = buildSoulBuckets(souls);
    const direct = buildPveSoulIndex(souls, { maxLevelOnly: true, sixStarOnly: true });
    const reused = buildPveSoulIndexFromBuckets(buckets);

    expect(reused.totalMissingInnate).toBe(direct.totalMissingInnate);
    expect([...reused.missingInnateBySuit.entries()]).toEqual([
      ...direct.missingInnateBySuit.entries(),
    ]);
    expect(reused.byPosition.map((slot) => slot.map((s) => s.soul.uid))).toEqual(
      direct.byPosition.map((slot) => slot.map((s) => s.soul.uid)),
    );
    expect(buckets.maxByUid.get('k1')?.suitId).toBe('300048');
    expect(buckets.fastestBySlot[0]?.uid).toBe('k1');
  });

  it('analyzePveHeirlooms 与 prepareRadarInventory 复用 SoulBuckets 与原始扫描完全等价', () => {
    const souls: SoulRecord[] = [
      makeSoul('boss-hit', '300052', 1, {
        singleAttr: 1,
        randomAttrs: DPS_RANDOM_ATTRS,
        rolls: DPS_ROLLS,
      }),
      makeSoul('boss-miss', '300052', 3, { randomAttrs: DPS_RANDOM_ATTRS, rolls: DPS_ROLLS }),
      makeSoul('norm-hit', '300048', 1, { randomAttrs: DPS_RANDOM_ATTRS, rolls: DPS_ROLLS }),
      makeSoul('emb-1', '300048', 2, {
        level: 0,
        randomAttrs: DPS_RANDOM_ATTRS,
        rolls: DPS_ROLLS.slice(0, 4),
      }),
    ];
    const buckets = buildSoulBuckets(souls);

    const directHeirloom = analyzePveHeirlooms(souls);
    const reusedHeirloom = analyzePveHeirlooms(buckets);
    expect(reusedHeirloom.bossOutput.totalWithSpeed).toBe(directHeirloom.bossOutput.totalWithSpeed);
    expect(reusedHeirloom.bossOutput.insufficientInnateCount).toBe(
      directHeirloom.bossOutput.insufficientInnateCount,
    );
    expect(reusedHeirloom.normalOutput.totalWithSpeed).toBe(
      directHeirloom.normalOutput.totalWithSpeed,
    );

    const directRadar = prepareRadarInventory(souls);
    const reusedRadar = prepareRadarInventoryFromBuckets(buckets);
    expect(reusedRadar.mature.map((s) => s.uid)).toEqual(directRadar.mature.map((s) => s.uid));
    expect(reusedRadar.embryos.map((s) => s.uid)).toEqual(directRadar.embryos.map((s) => s.uid));
    expect(reusedRadar.missingSingleAttrCount).toBe(directRadar.missingSingleAttrCount);
  });

  it('isEffectiveBossInnate 零集合分配实现覆盖全部指标分支', () => {
    expect(isEffectiveBossInnate(null, 'attackCritDamage', true)).toBe(false);
    expect(isEffectiveBossInnate('crit', 'attackCritDamage', true)).toBe(true);
    expect(isEffectiveBossInnate('attackRate', 'attack', false)).toBe(true);
    expect(isEffectiveBossInnate('defenseRate', 'defenseCritDamage', false)).toBe(true);
    expect(isEffectiveBossInnate('hpRate', 'hp', false)).toBe(true);
    expect(isEffectiveBossInnate('effectHit', 'effectHit', false)).toBe(true);
    expect(isEffectiveBossInnate('effectResist', 'effectResist', false)).toBe(true);
    expect(isEffectiveBossInnate('attackRate', 'speed', false)).toBe(true);
    expect(isEffectiveBossInnate('attackRate', 'speed', true)).toBe(false);
  });

  it('公共展示格式、雷达几何与无 IndexedDB 内存缓存 LRU 淘汰工作正常', async () => {
    expect(stampClassName('neutral')).toBe('sa-stamp');
    expect(stampClassName('success', true)).toBe('sa-stamp sa-stamp--success sa-num');
    expect(formatSignedSpeed(17.125, 2)).toBe('+17.13');
    const suit = analyzeAccountRadar([]).coreSuits[0];
    expect(buildRadarInspectPayload(suit, suit.axes[0], [], 2).suitId).toBe(suit.suitId);

    expect(computeRadarGeometry([], undefined, true)).toBeNull();
    expect(labelAnchor(250)).toBe('start');
    expect(labelAnchor(100)).toBe('end');
    expect(labelAnchor(180)).toBe('middle');
    const geom = computeRadarGeometry(
      [
        { id: 'a', label: 'A', score: 80, potentialScore: 92, status: 'ok' },
        { id: 'b', label: 'B', score: 60, potentialScore: 60, status: 'ok' },
        { id: 'c', label: 'C', score: 90, potentialScore: 90, status: 'ok' },
      ],
      [
        { id: 's1', name: '套1', scores: [80, 60, 90] },
        { id: 's2', name: '套2', scores: [70, 50, 85] },
      ],
      true,
    );
    expect(geom?.overlayPolygons).toHaveLength(2);
    expect(geom?.potentialPoints).toBeNull();

    await clearFullAnalysisCache();
    const originalIdb = globalThis.indexedDB;
    Object.defineProperty(globalThis, 'indexedDB', { value: undefined, configurable: true });
    try {
      for (let i = 0; i < 8; i++) await writeFullAnalysisCache(makeMinimalSnapshot(`acc-${i}`, i));
      expect(await readFullAnalysisCache('acc-0')).toBeNull();
      expect(await readFullAnalysisCache('acc-7')).not.toBeNull();
    } finally {
      Object.defineProperty(globalThis, 'indexedDB', { value: originalIdb, configurable: true });
      await clearFullAnalysisCache();
    }
  });
});
