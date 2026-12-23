/** @file 覆盖御魂分析 PVE 分支定界、散件线性 DP、四件套线性求解与索引分桶边界。 */
import { describe, expect, it } from 'vitest';
import { createPvePruneCache } from '../src/features/soul-analysis/model/pve-branch-helpers';
import { solveBranchAndBoundPve } from '../src/features/soul-analysis/model/pve-branch-solver';
import { buildPveSoulIndex } from '../src/features/soul-analysis/model/pve-bucket';
import { solveLinearPve } from '../src/features/soul-analysis/model/pve-linear-solver';
import { createTaskProjection } from '../src/features/soul-analysis/model/pve-prune';
import type { TaskProjection } from '../src/features/soul-analysis/model/pve-prune';
import {
  primaryBonusKey,
  solveScatterLinearDp,
} from '../src/features/soul-analysis/model/pve-scatter-dp';
import type { SoulRecord } from '../src/shared/types/account-types';

/** 构造 PVE 求解器测试御魂。 */
function pveSoul(
  uid: string,
  pos: number,
  suitId: number,
  extra: Partial<SoulRecord> = {},
): SoulRecord {
  const mainKey =
    pos === 1
      ? 'attackAdditionVal'
      : pos === 3
        ? 'defenseAdditionVal'
        : pos === 5
          ? 'maxHpAdditionVal'
          : 'attackAdditionRate';
  return {
    uid,
    equipId: (10 + pos) * 10000 + 6,
    suitId,
    strongLevel: 15,
    baseAttrs: { [mainKey]: pos === 1 ? 486 : 0.55 },
    randomAttrs: {
      critRateAdditionVal: 0.18,
      critPowerAdditionVal: 0.2,
      speedAdditionVal: 6,
      debuffEnhance: 0.15,
      debuffResist: 0.15,
      maxHpAdditionRate: 0.12,
    },
    ...extra,
  } as SoulRecord;
}

const baseHero = {
  attack: 3200,
  hp: 11000,
  defense: 400,
  speed: 110,
  crit: 0.1,
  critDamage: 1.5,
  effectHit: 0,
  effectResist: 0,
};

describe('soul-analysis PVE 分支定界、线性 DP 与索引分桶边界', () => {
  it('pve-bucket、pve-scatter-dp 与 pve-linear-solver 覆盖非法记录、全线性指标与缺槽短路', () => {
    const rawSouls: SoulRecord[] = [
      { uid: 'bad-pos', equipId: 99, suitId: 300030, strongLevel: 15 } as SoulRecord,
      { uid: 'bad-base', equipId: 110006, suitId: 300030, strongLevel: 15 } as SoulRecord,
      {
        uid: 'no-suit',
        equipId: 110006,
        suitId: undefined,
        strongLevel: 15,
        baseAttrs: { attackAdditionVal: 486 },
      } as unknown as SoulRecord,
      ...[1, 2, 3, 4, 5, 6].map((p) => pveSoul(`a${p}`, p, 300030)),
      ...[1, 2, 3, 4, 5, 6].map((p) => pveSoul(`b${p}`, p, 300010)),
      ...[1, 2].map((p) => pveSoul(`c${p}`, p, 300019)),
    ];
    const index = buildPveSoulIndex(rawSouls, { maxLevelOnly: true, sixStarOnly: true });
    expect(index.byPosition[1].length).toBeGreaterThanOrEqual(2);

    const makeProj = (metric: TaskProjection['metric']): TaskProjection =>
      createTaskProjection(metric, baseHero, false, null);
    expect(primaryBonusKey(makeProj('hp'))).toBe('hpRate');
    expect(primaryBonusKey(makeProj('effectHit'))).toBe('effectHit');
    expect(primaryBonusKey(makeProj('effectResist'))).toBe('effectResist');
    expect(primaryBonusKey(makeProj('speed'))).toBeNull();

    expect(solveScatterLinearDp(index, makeProj('hp'), undefined, false).items).toHaveLength(6);
    expect(solveScatterLinearDp(index, makeProj('effectHit'), undefined, false).items).toHaveLength(
      6,
    );
    expect(
      solveScatterLinearDp(index, makeProj('attack'), { 2: ['speedAdditionVal'] }, false).items,
    ).toEqual([]);

    expect(
      solveLinearPve(
        index,
        { kind: 'fourPlusTwo', fourSuitId: '300019', twoSuitId: '300030' },
        makeProj('attack'),
        undefined,
        false,
      ).items,
    ).toEqual([]);
    expect(
      solveLinearPve(
        index,
        { kind: 'fourPlusTwo', fourSuitId: '300030', twoSuitId: null },
        makeProj('attack'),
        undefined,
        false,
      ).items,
    ).toHaveLength(6);
  });

  it('pve-branch-solver 覆盖带缓存 4+任意2、非乘积约束求解、缺槽 4+2 跳过与预算截断', () => {
    const souls = [
      ...[1, 2, 3, 4, 5, 6].flatMap((p) => [
        pveSoul(`p${p}a`, p, 300030),
        pveSoul(`p${p}b`, p, 300030, {
          randomAttrs: {
            critRateAdditionVal: 0.16,
            critPowerAdditionVal: 0.18,
            speedAdditionVal: 8,
          },
        }),
      ]),
      pveSoul('t1', 1, 300010),
    ];
    const index = buildPveSoulIndex(souls, { maxLevelOnly: true, sixStarOnly: true });
    const pruneCache = createPvePruneCache();
    const linearProj = createTaskProjection('attack', baseHero, false, 120);

    const res1 = solveBranchAndBoundPve({
      index,
      fourSuitId: '300030',
      twoSuitId: null,
      projection: linearProj,
      requireFullCrit: false,
      minSpeed: 120,
      validInnateOnly: false,
      maxBranches: 5000,
      pruneCache,
    });
    expect(res1.items).toHaveLength(6);
    const res2 = solveBranchAndBoundPve({
      index,
      fourSuitId: '300030',
      twoSuitId: null,
      projection: linearProj,
      requireFullCrit: false,
      minSpeed: 120,
      validInnateOnly: false,
      maxBranches: 1,
      pruneCache,
    });
    expect(res2.truncated).toBe(true);

    const resMiss = solveBranchAndBoundPve({
      index,
      fourSuitId: '300030',
      twoSuitId: '300010',
      projection: linearProj,
      requireFullCrit: false,
      minSpeed: null,
      validInnateOnly: false,
      maxBranches: 500,
    });
    expect(resMiss.items).toEqual([]);
  });
});
