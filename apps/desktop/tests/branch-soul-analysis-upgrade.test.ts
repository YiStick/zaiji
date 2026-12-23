/** @file 补齐御魂分析一速胚子扫描、胚子评分、强化诊断与分桶回退的分支覆盖。 */
import { describe, expect, it } from 'vitest';
import type { SoulRecord } from '../src/shared/types/account-types';
import { buildSoulBuckets } from '../src/features/soul-analysis/model/soul-buckets';
import type {
  SpeedAnalysisReport,
  SpeedSetResult,
} from '../src/features/soul-analysis/model/speed-types';
import { diagnoseLoadoutUpgrade } from '../src/features/soul-analysis/model/upgrade-advisor';
import {
  effectiveStatsOf,
  evaluateEmbryoPotential,
  focusValueScore,
  formatEmbryoReason,
} from '../src/features/soul-analysis/model/upgrade-embryo-score';
import { scanSpeedUpgradeEmbryos } from '../src/features/soul-analysis/model/upgrade-speed-scan';

/** 基础四腿满事件列表。 */
const BASE_ROLLS: [string, number][] = [
  ['speedAdditionVal', 2.7],
  ['critRateAdditionVal', 0.03],
  ['critPowerAdditionVal', 0.04],
  ['attackAdditionRate', 0.03],
];

/** 构造六星胚子。@param patch 覆写字段。@returns 六星御魂样本。 */
function mkEmb(patch: Partial<SoulRecord>): SoulRecord {
  return {
    uid: 'emb-1',
    suitId: 300010,
    name: '招财猫',
    equipId: 110006,
    strongLevel: 0,
    baseAttrs: { attackAdditionVal: 81 },
    randomAttrs: {
      speedAdditionVal: 2.7,
      critRateAdditionVal: 0.03,
      critPowerAdditionVal: 0.04,
      attackAdditionRate: 0.03,
    },
    randomAttrRolls: BASE_ROLLS,
    ...patch,
  };
}

/** 构造一速目标条目。@param patch 覆写字段。@returns SpeedSetResult。 */
function mkSpeed(patch: Partial<SpeedSetResult>): SpeedSetResult {
  return {
    id: 'scatter-1',
    label: '散件一速',
    category: 'scatter',
    suitId: null,
    resolvedSuitId: null,
    status: 'ready',
    soulSpeed: 155,
    weakestSlot: 3,
    gapToNextInteger: 0.3,
    pieces: [],
    ...patch,
  } as unknown as SpeedSetResult;
}

describe('soul-analysis 胚子扫描、评分、诊断与分桶分支覆盖', () => {
  it('scanSpeedUpgradeEmbryos 覆盖冲头/冲命中尾/冲抵抗尾/半成品与套组瓶颈匹配', () => {
    const semiRolls: [string, number][] = [...BASE_ROLLS, ['speedAdditionVal', 2.8]];
    const mkSemi = (uid: string, equipId: number, baseAttrs?: SoulRecord['baseAttrs']) =>
      mkEmb({
        uid,
        equipId,
        strongLevel: 3,
        randomAttrRolls: semiRolls,
        ...(baseAttrs ? { baseAttrs } : {}),
      });
    const souls = [
      mkSemi('e-head-semi', 120006, { speedAdditionVal: 20 }),
      mkEmb({ uid: 'e-head-0', equipId: 120006, baseAttrs: { speedAdditionVal: 12 } }),
      mkSemi('e-hit-semi', 140006, { debuffEnhance: 0.12 }),
      mkSemi('e-res-semi', 140006, { debuffResist: 0.12 }),
      mkSemi('e-semi-1', 110006),
      mkEmb({ uid: 'e-slot4-atk', equipId: 140006, baseAttrs: { attackAdditionRate: 0.1 } }),
      mkEmb({
        uid: 'e-missed',
        equipId: 130006,
        strongLevel: 3,
        randomAttrs: { speedAdditionVal: 2.7, attackAdditionRate: 0.06, defenseAdditionVal: 15 },
        randomAttrRolls: [
          ['speedAdditionVal', 2.7],
          ['attackAdditionRate', 0.03],
          ['defenseAdditionVal', 15],
          ['attackAdditionRate', 0.03],
        ],
      }),
      mkEmb({ uid: 'e-norolls', randomAttrRolls: undefined }),
    ];
    const buckets = buildSoulBuckets(souls);
    const report = {
      allItems: [
        mkSpeed({ id: 'scatter-1', weakestSlot: 1 }),
        mkSpeed({ id: 'hit-scatter', category: 'hit' }),
        mkSpeed({ id: 'resist-scatter', category: 'resist' }),
        mkSpeed({ id: 'hit-300010', category: 'hit', suitId: '300010' }),
        mkSpeed({ id: 'res-300010', category: 'resist', suitId: '300010' }),
        mkSpeed({ id: 'basic-300010', category: 'basic', suitId: '300010', weakestSlot: 1 }),
      ],
    } as unknown as SpeedAnalysisReport;
    const found = scanSpeedUpgradeEmbryos(report, buckets, 30);
    expect(found.some((i) => i.categoryTag?.includes('冲头双速 · 全中速未歪'))).toBe(true);
    expect(found.some((i) => i.categoryTag?.includes('冲命中尾 · 全中速未歪'))).toBe(true);
    expect(found.some((i) => i.categoryTag?.includes('冲抵抗尾 · 全中速未歪'))).toBe(true);
    expect(found.some((i) => i.categoryTag?.includes('全中速半成品'))).toBe(true);
    expect(found.some((i) => i.embryo.uid === 'e-missed')).toBe(false);
    expect(scanSpeedUpgradeEmbryos(null, buckets, 5).length).toBeLessThanOrEqual(5);
  });

  it('upgrade-embryo-score、upgrade-advisor 与 soul-buckets 覆盖缺 uid/缺主属性/低潜跳过', () => {
    expect(formatEmbryoReason(2, 0, 0, 0, 5, 3)).toContain('尚有空腿');
    expect(focusValueScore(null, ['speedAdditionVal'])).toBe(0);
    expect(focusValueScore({ customUnknownKey: 5 }, ['customUnknownKey'])).toBe(5);
    expect(effectiveStatsOf(mkEmb({}), ['speedAdditionVal'])).not.toBeNull();

    const bareMax: SoulRecord = {
      uid: '',
      suitId: 999888,
      name: undefined,
      equipId: 110006,
      strongLevel: 15,
      baseAttrs: undefined,
      randomAttrs: { speedAdditionVal: 2.7 },
    };
    const defRolls: [string, number][] = Array.from({ length: 4 }, () => [
      'defenseAdditionVal',
      15,
    ]);
    const zeroCore = mkEmb({
      uid: 'e-zero',
      equipId: 150006,
      strongLevel: 12,
      randomAttrs: {
        defenseAdditionVal: 75,
        attackAdditionVal: 20,
        maxHpAdditionVal: 100,
        debuffResist: 0.03,
      },
      randomAttrRolls: [
        ['defenseAdditionVal', 15],
        ['attackAdditionVal', 20],
        ['maxHpAdditionVal', 100],
        ['debuffResist', 0.03],
        ...defRolls,
      ],
    });
    const lowCap = mkEmb({
      uid: 'e-low',
      equipId: 160006,
      strongLevel: 12,
      randomAttrs: { speedAdditionVal: 2.7, defenseAdditionVal: 75, attackAdditionVal: 20 },
      randomAttrRolls: [
        ['speedAdditionVal', 2.7],
        ['defenseAdditionVal', 15],
        ['attackAdditionVal', 20],
        ...defRolls,
      ],
    });
    const buckets = buildSoulBuckets([bareMax, zeroCore, lowCap, mkEmb({ uid: 'e-ok' })]);
    expect(buckets.maxSixStar[0]?.uid).toBe('index-0');
    expect(buckets.maxSixStar[0]?.mainAttr).toBeNull();
    expect(buckets.maxSixStar[0]?.suitName).toBe('未识别御魂');
    expect(
      evaluateEmbryoPotential(
        buckets.embryos.find((e) => e.uid === 'e-zero')!,
        ['speedAdditionVal'],
        2,
      ),
    ).toBeNull();
    expect(
      evaluateEmbryoPotential(
        buckets.embryos.find((e) => e.uid === 'e-low')!,
        ['speedAdditionVal'],
        6,
      ),
    ).toBeNull();

    const advice = diagnoseLoadoutUpgrade(
      {
        targetId: 't-bare',
        targetLabel: '测试诊断',
        pieces: [{ ...bareMax, uid: undefined, suitId: undefined }],
        focusKeys: ['speedAdditionVal'],
      },
      buckets,
    );
    expect(advice.targetId).toBe('t-bare');
  });
});
