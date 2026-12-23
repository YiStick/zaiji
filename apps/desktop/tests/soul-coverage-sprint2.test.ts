/** @file 补齐大库存种子搜索、基线对比提取与全量分析管线多阶段中止覆盖。 */
import { describe, expect, it } from 'vitest';
import type { AccountSnapshot, SoulRecord } from '../src/shared/types/account-types';
import { pveAssistPresets } from '../src/features/soul-analysis/model/pve-assist-presets';
import type {
  PveAssistOptions,
  PveMatrixOptions,
} from '../src/features/soul-analysis/model/pve-types';
import type { SpeedSolveModes } from '../src/features/soul-analysis/model/speed-types';
import { executeFullAnalysisPipeline } from '../src/features/soul-analysis/services/full-analysis-pipeline';
import {
  evaluateBaselineDiff,
  extractBaselineLoadouts,
} from '../src/features/soul-calculator/hooks/baseline-loadout';
import { blankPanel } from '../src/features/soul-calculator/model/config';
import { emptyBonus } from '../src/features/soul-calculator/model/panel';
import type { OrderedSoul } from '../src/features/soul-calculator/model/search-order';
import { seedSearch } from '../src/features/soul-calculator/model/search-seeds';
import type { SearchOptions } from '../src/features/soul-calculator/model/search-types';

/** 构造每号位 count 件六星满级狂骨样本。@param count 每号位件数。@returns 御魂数组。 */
function sampleBatch(count: number): SoulRecord[] {
  const list: SoulRecord[] = [];
  for (let pos = 1; pos <= 6; pos++) {
    for (let i = 0; i < count; i++) {
      list.push({
        uid: `sp2-${pos}-${i}`,
        suitId: i % 2 === 0 ? 300048 : 300030,
        name: i % 2 === 0 ? '狂骨' : '破势',
        equipId: 100006 + pos * 10000,
        strongLevel: 15,
        baseAttrs: pos === 2 ? { speedAdditionVal: 57 } : { maxHpAdditionRate: 0.55 },
        randomAttrs: {
          speedAdditionVal: 4 + i * 0.3,
          critRateAdditionVal: 0.14,
          critPowerAdditionVal: 0.2 + i * 0.01,
          maxHpAdditionRate: 0.1 + i * 0.01,
          defenseAdditionRate: 0.1 + i * 0.01,
        },
      });
    }
  }
  return list;
}

const BASE_SEARCH_OPTS: SearchOptions = {
  base: {
    ...blankPanel,
    attack: 3000,
    hp: 12000,
    defense: 500,
    speed: 115,
    crit: 0.1,
    critDamage: 1.5,
  },
  extra: emptyBonus,
  metric: 'hpDamage',
  constraints: [],
  sets: [],
  mainAttrs: {},
  maxLevel: true,
  sixStarOnly: true,
  limit: 10000,
  resultLimit: 15,
};

const MATRIX_OPTS: PveMatrixOptions = {
  heroId: '361',
  fullCritOnly: false,
  superStar: false,
  minSpeed: null,
  validInnateOnly: false,
  includeExtendedColumns: false,
  maxLevelOnly: true,
  sixStarOnly: true,
  maxBranches: 16,
};

const ASSIST_OPTS: PveAssistOptions = {
  maxLevelOnly: true,
  sixStarOnly: true,
  validInnateOnly: false,
  enabledPresetIds: [pveAssistPresets[0].id],
  maxBranches: 16,
};

describe('search-seeds、baseline-loadout 与 full-analysis-pipeline 冲刺覆盖', () => {
  it('seedSearch 在百万组合规模下覆盖生命/防御/速度/无效比率四类分支', () => {
    /** 每号位 10 件（10^6 = 1,000,000）触发正式种子搜索。 */
    const all = sampleBatch(10);
    const ordered: OrderedSoul[][] = [1, 2, 3, 4, 5, 6].map((pos) =>
      all
        .filter((s) => Math.floor(((s.equipId ?? 0) - 100006) / 10000) === pos)
        .map((soul, idx) => ({
          soul,
          bonus: {
            ...emptyBonus,
            hpRate: 0.1 + idx * 0.01,
            defenseRate: 0.1 + idx * 0.01,
            crit: 0.14,
            critDamage: 0.2 + idx * 0.01,
            speed: 4 + idx * 0.3,
          },
        })),
    );
    for (const metric of ['hpDamage', 'defenseDamage', 'speed'] as const) {
      const opts: SearchOptions = { ...BASE_SEARCH_OPTS, metric };
      const checked = seedSearch(ordered, opts, () => undefined);
      if (metric === 'speed') expect(checked).toBe(0);
      else expect(checked).toBeGreaterThan(0);
    }
    /** 裸暴伤为 0 导致 ratio 非有限数时安全提前返回 0。 */
    const zeroCdOpts: SearchOptions = {
      ...BASE_SEARCH_OPTS,
      base: { ...BASE_SEARCH_OPTS.base, critDamage: 0 },
    };
    expect(seedSearch(ordered, zeroCdOpts, () => undefined)).toBe(0);
  });

  it('baseline-loadout 覆盖预设/方案提取、重复去重、不完整跳过与差值核算', () => {
    const souls = sampleBatch(1);
    const uids = souls.map((s) => s.uid);
    const snapshot = {
      souls,
      heroes: [{ heroId: 361, heroUid: 'h-1' }],
      team_presets: {
        teams: [
          {
            id: 't1',
            name: '魂土队',
            loadouts: {
              'h-1': { source: 'preset', uids },
              'h-dup': { source: 'preset', uids },
              'h-short': { source: 'preset', uids: uids.slice(0, 3) },
              'h-live': { source: 'live', uids },
            },
          },
        ],
      },
      soul_plans: [
        { index: 1, name: '重复方案', uids, bindings: [{ heroUid: 'h-1' }] },
        { index: 2, name: '缺失方案', uids: ['missing-1'], bindings: [] },
      ],
    } as unknown as AccountSnapshot;

    expect(extractBaselineLoadouts(null, '361')).toEqual([]);
    const list = extractBaselineLoadouts(snapshot, '361');
    expect(list).toHaveLength(1);
    expect(list[0].matchesHero).toBe(true);
    const diff = evaluateBaselineDiff(souls, souls, BASE_SEARCH_OPTS, '');
    expect(diff.delta).toBe(0);
  });

  it('full-analysis-pipeline 覆盖全量管线各阶段取消检查提前返回 null', () => {
    const souls = sampleBatch(1);
    const speedModes: SpeedSolveModes = {
      threshold: 'true17',
      hitMode: 'slot4_hit',
      resistMode: 'slot4_res',
      offenseMode: 'pure_speed',
    };
    for (const stopAt of [1, 2, 3, 4, 5, 6, 7]) {
      let checks = 0;
      const snap = executeFullAnalysisPipeline(
        {
          accountKey: '1:777',
          capturedAt: '2026-11-30T00:00:00Z',
          souls,
          speedModes,
          matrixOptions: MATRIX_OPTS,
          assistOptions: ASSIST_OPTS,
        },
        () => {
          checks += 1;
          return checks >= stopAt;
        },
        () => undefined,
      );
      expect(snap).toBeNull();
    }
  });
});
