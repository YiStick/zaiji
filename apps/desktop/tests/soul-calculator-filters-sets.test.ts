/** @file 验证 4+属性2、必带首领2、2+2+2、对怪增伤口径与仅未装备/排除方案占用过滤。 */
import { describe, expect, it } from 'vitest';
import type { AccountSnapshot, SoulRecord } from '../src/shared/types/account-types';
import { emptyBonus } from '../src/features/soul-calculator/model/panel';
import { searchSouls } from '../src/features/soul-calculator/model/search';
import type { SearchOptions } from '../src/features/soul-calculator/model/search-types';
import { computeSetDamageBonus } from '../src/features/soul-calculator/model/set-damage-bonus';
import { collectSnapshotOccupiedUids } from '../src/features/soul-calculator/model/soul-filters';
import { countMissingSoulData } from '../src/features/soul-calculator/model/soul-data-check';
import { validateOptions } from '../src/features/soul-calculator/model/validate-options';

const base = {
  attack: 3300,
  hp: 11000,
  defense: 450,
  speed: 115,
  crit: 0.1,
  critDamage: 1.5,
  effectHit: 0.1,
  effectResist: 0.05,
};

/** 构造六星满级御魂。@param uid 标识。@param pos 号位。@param suitId 套装。@param extra 覆盖项。 */
function makeSoul(
  uid: string,
  pos: number,
  suitId: number,
  extra: Partial<SoulRecord> = {},
): SoulRecord {
  return {
    uid,
    equipId: (10 + pos) * 10000 + 6,
    suitId,
    strongLevel: 15,
    inHero: false,
    inPlan: false,
    baseAttrs: {},
    randomAttrs: {},
    ...extra,
  };
}

/** 构造搜索参数。@param overrides 覆盖项。 */
function makeOptions(overrides: Partial<SearchOptions> = {}): SearchOptions {
  return {
    base,
    extra: emptyBonus,
    metric: 'damage',
    constraints: [],
    sets: [],
    mainAttrs: {},
    maxLevel: true,
    sixStarOnly: true,
    limit: 100000,
    resultLimit: 15,
    ...overrides,
  };
}

describe('套装组（4+属性2 / 必带首领2 / 2+2+2）与对怪增伤口径', () => {
  it('支持 4+暴击2（含异套 4+2），拒绝 4+散件', () => {
    const souls = [
      ...[1, 2, 3, 4].map((p) =>
        makeSoul(`ps-${p}`, p, 300030, { randomAttrs: { critPowerAdditionVal: 0.1 } }),
      ),
      makeSoul('zn-5', 5, 300036, { randomAttrs: { critPowerAdditionVal: 0.1 } }),
      makeSoul('zn-6', 6, 300036, { randomAttrs: { critPowerAdditionVal: 0.1 } }),
      makeSoul('wq-5', 5, 300026, { randomAttrs: { critPowerAdditionVal: 0.5 } }),
      makeSoul('kg-6', 6, 300048, { randomAttrs: { critPowerAdditionVal: 0.5 } }),
    ];
    const res = searchSouls(
      souls,
      makeOptions({
        sets: [{ id: '300030', count: 4 }],
        setGroups: [{ direction: '暴击套', count: 2 }],
      }),
    );
    expect(res.result?.pieces[4].uid).toBe('zn-5');
    expect(res.result?.pieces[5].uid).toBe('zn-6');
    expect(res.result?.panel.crit).toBeCloseTo(0.4);
    expect(res.result?.activeSets?.map((item) => item.name)).toEqual(['破势', '针女']);
  });

  it('必带首领 2 件套要求同种首领凑齐两件，2+2+2 拒绝 4+2 冒充三套两件', () => {
    const bossSouls = [
      ...[1, 2, 3, 4].map((p) => makeSoul(`ps-${p}`, p, 300030)),
      makeSoul('hkl-5', 5, 300052, { singleAttr: 4 }),
      makeSoul('hkl-6', 6, 300052, { singleAttr: 1 }),
      makeSoul('gj-6', 6, 300077, { singleAttr: 4, randomAttrs: { critPowerAdditionVal: 0.9 } }),
    ];
    const bossRes = searchSouls(
      bossSouls,
      makeOptions({
        sets: [{ id: '300030', count: 4 }],
        setGroups: [{ direction: '首领御魂', count: 2 }],
      }),
    );
    expect(bossRes.result?.pieces[5].uid).toBe('hkl-6');
    const fourPlusTwoOnly = [
      ...[1, 2, 3, 4].map((p) => makeSoul(`a-${p}`, p, 300030)),
      makeSoul('b-5', 5, 300036),
      makeSoul('b-6', 6, 300036),
    ];
    const triCrit = searchSouls(
      fourPlusTwoOnly,
      makeOptions({
        setGroups: [
          { direction: '暴击套', count: 2 },
          { direction: '暴击套', count: 2 },
          { direction: '暴击套', count: 2 },
        ],
      }),
    );
    expect(triCrit.result).toBeNull();
    expect(
      validateOptions(
        makeOptions({
          sets: [{ id: '300030', count: 4 }],
          setGroups: [{ direction: '首领御魂', count: 2 }],
        }),
        [{ id: '', direction: '首领御魂', count: 2, anyInDirection: true }],
      ),
    ).toBe('');
  });

  it('默认纯面板与可选对怪增伤口径（狂骨×荒骷髅）无损寻优', () => {
    const souls = [
      ...[1, 2, 3, 4].map((p) =>
        makeSoul(`ps-${p}`, p, 300030, { randomAttrs: { attackAdditionVal: 50 } }),
      ),
      ...[1, 2, 3, 4].map((p) =>
        makeSoul(`kg-${p}`, p, 300048, { randomAttrs: { attackAdditionVal: 10 } }),
      ),
      makeSoul('hkl-5', 5, 300052, { singleAttr: 1 }),
      makeSoul('hkl-6', 6, 300052, { singleAttr: 1 }),
      makeSoul('zn-5', 5, 300036, { randomAttrs: { attackAdditionVal: 300 } }),
      makeSoul('zn-6', 6, 300036, { randomAttrs: { attackAdditionVal: 300 } }),
    ];
    expect(
      searchSouls(souls, makeOptions({ damageBonusMode: 'panel' })).result?.damageMultiplier,
    ).toBe(1);
    const bonusRes = searchSouls(
      souls,
      makeOptions({ damageBonusMode: 'with-set-bonus', damageBonusOptions: { kyokotsuOrbs: 8 } }),
    );
    expect(bonusRes.result?.damageMultiplier).toBeCloseTo(1.64 * 1.1);
    expect(
      computeSetDamageBonus(bonusRes.result!.pieces, { kyokotsuOrbs: 5 }).totalMultiplier,
    ).toBeCloseTo(1.4 * 1.1);
  });

  it('仅未装备、排除方案占用、排除指定御魂与白名单放行精准生效', () => {
    const souls = [
      ...[1, 2, 3, 4, 5].map((p) => makeSoul(`ok-${p}`, p, 300030)),
      makeSoul('equipped-6', 6, 300030, { inHero: true, randomAttrs: { speedAdditionVal: 30 } }),
      makeSoul('unknown-6', 6, 300030, { inHero: null, randomAttrs: { speedAdditionVal: 25 } }),
      makeSoul('plan-6', 6, 300030, { inPlan: true, randomAttrs: { speedAdditionVal: 20 } }),
      makeSoul('free-6', 6, 300030, { randomAttrs: { speedAdditionVal: 10 } }),
    ];
    const strict = searchSouls(
      souls,
      makeOptions({ metric: 'speed', unequippedOnly: true, excludeInPlan: true }),
    );
    expect(strict.result?.pieces[5].uid).toBe('free-6');
    const allowSelf = searchSouls(
      souls,
      makeOptions({ metric: 'speed', unequippedOnly: true, allowedUids: ['equipped-6'] }),
    );
    expect(allowSelf.result?.pieces[5].uid).toBe('equipped-6');
    const snapshot = {
      souls,
      team_presets: {
        groups: [],
        equipmentError: null,
        teams: [
          {
            id: 't1',
            name: '魂土',
            heroUids: ['h1'],
            onmyojiUid: null,
            loadouts: { h1: { source: 'preset', uids: ['free-6'] } },
          },
        ],
      },
      soul_plans: [{ index: 1, name: '方案1', uids: ['ok-1'], bindings: [] }],
    } as unknown as AccountSnapshot;
    const occupied = collectSnapshotOccupiedUids(snapshot);
    expect(occupied).toEqual(expect.arrayContaining(['free-6', 'ok-1', 'plan-6']));
    expect(
      countMissingSoulData(
        [makeSoul('bad-boss', 1, 300052, { inHero: true, singleAttr: null })],
        makeOptions({ unequippedOnly: true }),
      ),
    ).toBe(0);
  });
});
