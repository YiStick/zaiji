/** @file 覆盖 PVE 分支定界辅助函数与展示格式化工具边界分支。 */
import { describe, expect, it } from 'vitest';
import type { SoulRecord } from '../src/shared/types/account-types';
import {
  formatPveMetricValue,
  formatPvePanelBrief,
  getPveTierMeta,
} from '../src/features/soul-analysis/components/pve-display-format';
import {
  basePrimaryValue,
  buildScatterPairLayer,
  buildSuffixBounds,
  prunePositionBuckets,
} from '../src/features/soul-analysis/model/pve-branch-helpers';
import { buildPveSoulIndex } from '../src/features/soul-analysis/model/pve-bucket';
import { createTaskProjection } from '../src/features/soul-analysis/model/pve-prune';
import type { PveLoadoutResult, PveMetric } from '../src/features/soul-analysis/model/pve-types';
import { blankPanel } from '../src/features/soul-calculator/model/config';

/** 构造带不同套装与 1/2 号位的测试御魂。@returns 四件六星满级样本。 */
function makePveSouls(): SoulRecord[] {
  return [
    {
      uid: 'a1',
      suitId: 300048,
      name: '狂骨',
      equipId: 110006,
      strongLevel: 15,
      baseAttrs: { attackAdditionVal: 486 },
      randomAttrs: { critRateAdditionVal: 0.14, critPowerAdditionVal: 0.2, speedAdditionVal: 5 },
    },
    {
      uid: 'a2',
      suitId: 300048,
      name: '狂骨',
      equipId: 120006,
      strongLevel: 15,
      baseAttrs: { attackAdditionRate: 0.55 },
      randomAttrs: { critRateAdditionVal: 0.14, critPowerAdditionVal: 0.22, speedAdditionVal: 8 },
    },
    {
      uid: 'b1',
      suitId: 300030,
      name: '破势',
      equipId: 110006,
      strongLevel: 15,
      baseAttrs: { attackAdditionVal: 486 },
      randomAttrs: { critRateAdditionVal: 0.17, critPowerAdditionVal: 0.15 },
    },
    {
      uid: 'b2',
      suitId: 300030,
      name: '破势',
      equipId: 120006,
      strongLevel: 15,
      baseAttrs: { attackAdditionRate: 0.55 },
      randomAttrs: { critRateAdditionVal: 0.17, critPowerAdditionVal: 0.18 },
    },
  ];
}

describe('PVE 分支辅助与展示格式化', () => {
  it('basePrimaryValue、buildSuffixBounds 与 buildScatterPairLayer 覆盖多指标与散件两件套', () => {
    const base = {
      ...blankPanel,
      attack: 3200,
      defense: 450,
      hp: 11000,
      speed: 118,
      crit: 0.1,
      critDamage: 1.5,
      effectHit: 0.2,
      effectResist: 0.3,
    };
    const metrics: PveMetric[] = [
      'attackCritDamage',
      'defenseCritDamage',
      'hpCritDamage',
      'critDamage',
      'speed',
      'effectHit',
      'effectResist',
    ];
    for (const metric of metrics) {
      const projection = createTaskProjection(metric, base, true, 128);
      expect(basePrimaryValue(projection)).toBeGreaterThan(0);
    }

    const index = buildPveSoulIndex(makePveSouls(), { maxLevelOnly: true, sixStarOnly: true });
    const projection = createTaskProjection('attackCritDamage', base, false, null);
    const req = {
      index,
      fourSuitId: '300048',
      twoSuitId: null,
      projection,
      requireFullCrit: false,
      minSpeed: null,
      validInnateOnly: false,
      maxBranches: 100,
    };
    const pruned = prunePositionBuckets(index.byPosition, req);
    const bounds = buildSuffixBounds([pruned[1], pruned[2]]);
    expect(bounds.maxPrimary[0]).toBeGreaterThan(0);

    const cache = new Map<string, ReturnType<typeof prunePositionBuckets>>();
    const scatterPairs = buildScatterPairLayer(req, 1, 2, pruned, cache);
    expect(scatterPairs.length).toBeGreaterThan(0);
    expect(cache.size).toBeGreaterThan(0);
  });

  it('pve-display-format 覆盖全部档位与指标格式化分支', () => {
    expect(getPveTierMeta('graduated').label).toBe('毕业');
    expect(getPveTierMeta('qualified').label).toBe('达标');
    expect(getPveTierMeta('below').label).toBe('未达标');
    expect(getPveTierMeta('empty').label).toBe('无解');

    expect(formatPveMetricValue(Number.NaN, 'attack', 'total')).toBe('—');
    expect(formatPveMetricValue(2.65, 'critDamage', 'bonus')).toBe('+265%');
    expect(formatPveMetricValue(24500, 'attackCritDamage', 'total')).toBe('24,500');
    expect(formatPveMetricValue(156.45, 'speed', 'total')).toBe('156.45');
    expect(formatPveMetricValue(9200, 'attack', 'total')).toBe('9200');

    const baseResult: PveLoadoutResult = {
      metric: 'attackCritDamage',
      panelMode: 'total',
      value: 20000,
      qualifiedLine: 18000,
      graduatedLine: 25000,
      tier: 'qualified',
      truncated: false,
      visited: 10,
      elapsedMs: 1,
      missingInnateCount: 0,
      totalPanel: {
        ...blankPanel,
        attack: 8000,
        defense: 600,
        hp: 15000,
        speed: 140,
        crit: 1,
        critDamage: 2.5,
        effectHit: 1.2,
      },
      bonusPanel: { ...blankPanel, speed: 25 },
      pieces: [],
    };
    expect(formatPvePanelBrief({ ...baseResult, tier: 'empty', reason: '无合适御魂' })).toBe(
      '无合适御魂',
    );
    const list: PveMetric[] = [
      'attackCritDamage',
      'defenseCritDamage',
      'hpCritDamage',
      'defense',
      'attack',
      'effectHit',
      'speed',
      'effectResist',
    ];
    for (const metric of list) {
      expect(formatPvePanelBrief({ ...baseResult, metric })).toContain(' ');
    }
  });
});
