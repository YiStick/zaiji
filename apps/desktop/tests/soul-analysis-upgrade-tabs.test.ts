/** @file 「一键提升筛选」三类分栏（速度 / PVE / 满属性多有效胚子）纯模型单元测试。 */
import { describe, expect, it } from 'vitest';
import type { PveBatchResult } from '../src/features/soul-analysis/model/pve-types';
import { buildSoulBuckets } from '../src/features/soul-analysis/model/soul-buckets';
import { analyzeSpeedSouls } from '../src/features/soul-analysis/model/speed-solver';
import { aggregateGlobalUpgradeEmbryos } from '../src/features/soul-analysis/model/upgrade-pve-aggregate';
import {
  buildGlobalUpgradeBuckets,
  buildPveUpgradeRequests,
  flattenGlobalUpgradeBuckets,
} from '../src/features/soul-analysis/model/upgrade-categorized';
import { scanMultiValidEmbryos } from '../src/features/soul-analysis/model/upgrade-multi-valid';
import { scanSpeedUpgradeEmbryos } from '../src/features/soul-analysis/model/upgrade-speed-scan';
import { fullAnalysisCacheVersion } from '../src/features/soul-analysis/services/full-analysis-types';
import {
  makeMultiValidSamples,
  makePveRankingSamples,
  makeSpeedTabSamples,
} from './soul-analysis-upgrade-tabs-fixtures';

describe('一键提升筛选 · 速度分栏扫描', () => {
  it('严校 2 号主速与未歪死，按冲头尾/全中速半成品 > 4腿高副速 > 3腿排序', () => {
    const buckets = buildSoulBuckets(makeSpeedTabSamples());
    const report = analyzeSpeedSouls(buckets);
    const items = scanSpeedUpgradeEmbryos(report, buckets, 20);
    const uids = items.map((i) => i.embryo.uid);

    expect(uids).not.toContain('slot2-atk-bad');
    expect(uids).not.toContain('missed-dead');
    expect(uids).toEqual(['head-semi', 'hit-tail', 'res-tail', 'four-normal', 'three-normal']);
    expect(items[0].categoryTag).toBe('冲头双速 · 全中速未歪');
    expect(items[0].embryo.reason).toBe(
      '4腿 +6 · 1 有效腿 · 强化 2/5 手（还剩 3 次，最多可中 5 手）',
    );
    expect(items[1].categoryTag).toBe('冲命中尾');
    expect(items[2].categoryTag).toBe('冲抵抗尾');
  });
});

describe('一键提升筛选 · PVE 综合排序与满属性多有效扫描', () => {
  it('PVE 排序中 4 腿多有效极品严格压过蹭到 9 个矩阵格的 3 腿单有效首领', () => {
    const buckets = buildSoulBuckets(makePveRankingSamples());
    const focusKeys = ['critRateAdditionVal', 'critPowerAdditionVal', 'attackAdditionRate'];
    const requests = [
      ...Array.from({ length: 9 }, (_, idx) => ({
        targetId: `matrix-${idx}`,
        targetLabel: `PVE · 套装${idx}×地震鲶`,
        pieces: [],
        focusKeys,
        mode: 'atk_crit' as const,
        preferredSuitIds: ['300053'],
      })),
      {
        targetId: 'matrix-kg',
        targetLabel: 'PVE · 狂骨×荒骷髅',
        pieces: [],
        focusKeys,
        mode: 'atk_crit' as const,
        preferredSuitIds: ['300048'],
      },
    ];
    const ranked = aggregateGlobalUpgradeEmbryos(requests, buckets, 10);
    expect(ranked.map((r) => r.embryo.uid)).toEqual(['kg-4leg-3valid', 'boss-3leg-1valid']);
    expect(ranked[1].leverageCount).toBe(9);
    expect(ranked[0].leverageCount).toBe(1);
  });

  it('满属性多有效仅收 initialLegs=4、≥3 有效、未歪废属性且主/固有对口的极品，并按 4有效>3有效>半成品>主流套排序', () => {
    const buckets = buildSoulBuckets(makeMultiValidSamples());
    const list = scanMultiValidEmbryos(buckets, 20);
    const uids = list.map((i) => i.embryo.uid);

    expect(uids).not.toContain('mv-3leg-reject');
    expect(uids).not.toContain('mv-missed-reject');
    expect(uids).not.toContain('mv-bad-main-reject');
    expect(uids).not.toContain('mv-bad-innate-reject');
    expect(uids.slice(0, 2)).toEqual(['mv-4v-semi', 'mv-4v-core']);
    expect(list[0].categoryTag).toBe('满4腿·4有效（攻暴爆速）');
    expect(list.find((i) => i.embryo.uid === 'mv-3v-res')?.categoryTag).toBe(
      '满4腿·3有效（速抗生）',
    );
    expect(list.find((i) => i.embryo.uid === 'mv-3v-def')?.categoryTag).toBe(
      '满4腿·3有效（防暴爆）',
    );
    expect(list.find((i) => i.embryo.uid === 'mv-3v-hp')?.categoryTag).toBe(
      '满4腿·3有效（生暴爆）',
    );
    expect(list.find((i) => i.embryo.uid === 'mv-3v-hit')?.categoryTag).toBe(
      '满4腿·3有效（速命防）',
    );

    const emptyPve: PveBatchResult = {
      version: 1,
      computedAt: 0,
      matrix: null,
      assists: [],
      totalElapsedMs: 0,
    };
    expect(buildPveUpgradeRequests(emptyPve)).toEqual([]);
    const grouped = buildGlobalUpgradeBuckets(null, emptyPve, buckets, 20);
    const flat = flattenGlobalUpgradeBuckets(grouped);
    expect(new Set(flat.map((i) => i.embryo.uid)).size).toBe(flat.length);
    expect(fullAnalysisCacheVersion).toBe(6);
  });
});
