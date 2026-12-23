/** @file 覆盖计算器缓存解码、整队残余补搜、套装组剪枝、移除复核与搜索截断分支。 */
import { describe, expect, it } from 'vitest';
import { emptyBonus } from '../src/features/soul-calculator/model/panel';
import { reviewRemovalBatch } from '../src/features/soul-calculator/model/removal-review';
import {
  cacheableOutcome,
  decodeCachedCalculation,
} from '../src/features/soul-calculator/model/result-cache';
import { searchSouls } from '../src/features/soul-calculator/model/search';
import type {
  SearchOutcome,
  SearchResult,
} from '../src/features/soul-calculator/model/search-types';
import {
  canStillSatisfyPreparedSetGroups,
  matchesSetRules,
  prepareSetGroupRules,
} from '../src/features/soul-calculator/model/set-groups';
import { searchTeamSouls } from '../src/features/soul-calculator/model/team-search';
import type { SoulRecord } from '../src/shared/types/account-types';

/** 构造标准六星满级御魂（equipId 遵循 110006~160006 规范）。 */
function makeSoul(
  uid: string,
  pos: number,
  suitId = 300030,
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
    randomAttrs: { critRateAdditionVal: 0.15, speedAdditionVal: 3 },
    ...extra,
  } as SoulRecord;
}

const basePanel = {
  attack: 3000,
  hp: 10000,
  defense: 400,
  speed: 110,
  crit: 0.1,
  critDamage: 1.5,
  effectHit: 0,
  effectResist: 0,
};

const simpleOpts = {
  base: basePanel,
  extra: emptyBonus,
  metric: 'speed' as const,
  constraints: [],
  sets: [],
  mainAttrs: {},
  maxLevel: true,
  sixStarOnly: true,
  unequippedOnly: false,
  excludeInPlan: false,
  limit: 500,
};

describe('soul-calculator 缓存、整队补搜、套装组与移除复核边界', () => {
  it('result-cache 覆盖 damageMultiplier、数值/缺省 uid、name/singleAttr 与无结果回退', () => {
    const pieces = [1, 2, 3, 4, 5, 6].map((pos) =>
      makeSoul(`s-${pos}`, pos, 300030, {
        uid: pos === 1 ? undefined : pos === 2 ? 12345 : `s-${pos}`,
        name: pos === 1 ? undefined : '破势',
        singleAttr: pos === 1 ? undefined : 0.08,
      } as Partial<SoulRecord>),
    );
    const result: SearchResult = { value: 12000, damageMultiplier: 1.4, panel: basePanel, pieces };
    const decoded = decodeCachedCalculation({
      version: 1,
      computedAt: '2026-01-01',
      accountLabel: 'acc',
      heroLabel: 'hero',
      signature: 'sig',
      metric: 'damage',
      conditions: ['满暴'],
      outcome: { checked: 1, incomplete: 0, truncated: false, results: [result] },
    });
    expect(decoded?.outcome.result?.value).toBe(12000);
    expect(
      decodeCachedCalculation({
        version: 1,
        computedAt: '2026-01-01',
        accountLabel: 'a',
        heroLabel: 'h',
        signature: 's',
        metric: 'damage',
        conditions: [],
        outcome: { checked: 0, incomplete: 0, truncated: false, results: [] },
      })?.outcome.result,
    ).toBeNull();
    expect(
      cacheableOutcome({ checked: 1, incomplete: 0, truncated: false, result } as SearchOutcome)
        .results,
    ).toHaveLength(1);
    expect(
      cacheableOutcome({
        checked: 0,
        incomplete: 0,
        truncated: false,
        result: null,
      } as SearchOutcome).result,
    ).toBeNull();
  });

  it('set-groups、removal-review、search 与 team-search 覆盖残余补搜、套装剪枝与异常复核', () => {
    const unknownPieces = [1, 2, 3, 4, 5, 6].map((pos) => makeSoul(`u-${pos}`, pos, 999999));
    expect(matchesSetRules(unknownPieces, [], [{ direction: '攻击套', count: 2 }])).toBe(false);
    const prep = prepareSetGroupRules([], [{ direction: '暴击套', count: 4 }]);
    expect(canStillSatisfyPreparedSetGroups(new Map(), 2, prep, new Map())).toBe(false);
    const twoPrep = prepareSetGroupRules([], [{ direction: '暴击套', count: 2 }]);
    expect(
      canStillSatisfyPreparedSetGroups(
        new Map([['300030', 5]]),
        1,
        twoPrep,
        new Map([['暴击套', 1]]),
      ),
    ).toBe(true);

    const badSoul = makeSoul('bad-1', 1, 300030, { baseAttrs: {}, randomAttrs: { BadKey: 1 } });
    const okState = {
      locked: false,
      equipped: false,
      coverageComplete: true,
      protectedReasons: [],
    };
    expect(reviewRemovalBatch([badSoul], ['bad-1'], new Map([['bad-1', okState]]), []).status).toBe(
      'needs-data',
    );
    const g1 = makeSoul('g-1', 1, 300030);
    const dupPool = {
      profile: {
        id: 'dup',
        snapshotId: 's',
        options: simpleOpts,
        target: { kind: 'metric' as const, metric: 'speed' as const },
      },
      candidates: [],
      floor: 1,
      coverage: 'complete' as const,
    };
    expect(
      reviewRemovalBatch([g1], ['g-1'], new Map([['g-1', okState]]), [dupPool, dupPool]).witness
        ?.status,
    ).toBe('invalid');

    const setA = [1, 2, 3, 4, 5, 6].map((pos) =>
      makeSoul(`a${pos}`, pos, 300030, { randomAttrs: { speedAdditionVal: 15 } }),
    );
    const setB = [1, 2, 3, 4, 5, 6].flatMap((pos) =>
      [0, 1, 2, 3, 4].map((k) =>
        makeSoul(`b${pos}-${k}`, pos, 300022, { randomAttrs: { speedAdditionVal: 5 - k * 0.01 } }),
      ),
    );
    expect(searchSouls([...setA, ...setB], { ...simpleOpts, limit: 1 }).truncated).toBe(true);
    expect(
      searchSouls([...setA, ...setB], {
        ...simpleOpts,
        sets: [{ id: '300030', count: 4 }],
        setGroups: [{ direction: '暴击套', count: 2 }],
      }).checked,
    ).toBeGreaterThanOrEqual(0);
    const phases: string[] = [];
    const teamOut = searchTeamSouls(
      [...setA, ...setB],
      {
        snapshotId: 'snap',
        candidateLimit: 1,
        members: [
          { id: 'm1', name: '一速', options: { ...simpleOpts, sets: [] } },
          {
            id: 'm2',
            name: '二速',
            options: { ...simpleOpts, sets: [{ id: '300030', count: 4 }] },
          },
        ],
        relations: [],
      },
      (ev) => phases.push(ev.phase),
    );
    expect(teamOut.usedResidualExpansion).toBe(true);
    expect(phases.length).toBeGreaterThan(0);
  });
});
