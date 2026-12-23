/** @file 覆盖御魂计算器剪枝数学界、乘积上界、增伤倍率上界、面板精度与阵容交接默认分支。 */
import { describe, expect, it } from 'vitest';
import {
  handoffMemberToSearchOptions,
  handoffToTeamSearchRequest,
} from '../src/features/soul-calculator/model/lineup-handoff-types';
import type { LineupHandoffMember } from '../src/features/soul-calculator/model/lineup-handoff-types';
import {
  createPanelBonus,
  critPrecisionState,
  emptyBonus,
  formatCritPrecisionNote,
  isExactFullCrit,
} from '../src/features/soul-calculator/model/panel';
import type { PanelStats } from '../src/features/soul-calculator/model/panel';
import { metricRange, suffixRanges } from '../src/features/soul-calculator/model/search-bounds';
import {
  metricMaxBound,
  metricMinBound,
} from '../src/features/soul-calculator/model/search-bounds-math';
import { productUpperBounds } from '../src/features/soul-calculator/model/search-product-bounds';
import type { OrderedSoul } from '../src/features/soul-calculator/model/search-order';
import type { Metric, SearchOptions } from '../src/features/soul-calculator/model/search-types';
import {
  maxReachableDamageMultiplier,
  resolveKyokotsuOrbs,
} from '../src/features/soul-calculator/model/set-damage-bonus';
import type { SoulRecord } from '../src/shared/types/account-types';

/** 构造面板对象，缺省项按常规非负基线填充。 */
function panel(overrides: Partial<PanelStats> = {}): PanelStats {
  return {
    attack: 3000,
    hp: 10000,
    defense: 400,
    speed: 110,
    crit: 0.5,
    critDamage: 1.5,
    effectHit: 0.2,
    effectResist: 0.1,
    ...overrides,
  };
}

/** 构造用于乘积上界测试的最小御魂条目。 */
function orderedSoul(pos: number, bonus = emptyBonus): OrderedSoul {
  return {
    soul: { uid: `u-${pos}`, suitId: 300030, pos, star: 6, level: 15 } as unknown as SoulRecord,
    bonus,
  };
}

describe('soul-calculator 剪枝数学界、乘积上界与增伤/面板边界', () => {
  it('metricMinBound / metricMaxBound / metricRange 覆盖全部指标与暴击越界、负期望分支', () => {
    const low = panel({ crit: -0.2, critDamage: 0.5, attack: 1000 });
    const high = panel({ crit: 1.4, critDamage: 2.5, attack: 4000 });
    const metrics: Metric[] = [
      'damage',
      'hpDamage',
      'healing',
      'shield',
      'defenseDamage',
      'damageExpectation',
      'hitPlusResist',
      'speed',
    ];
    for (const m of metrics) {
      const [lo, hi] = metricRange(low, high, m);
      expect(lo).toBeLessThanOrEqual(hi);
      expect(Number.isFinite(metricMinBound(low, high, m))).toBe(true);
      expect(Number.isFinite(metricMaxBound(low, high, m))).toBe(true);
    }
    /** 覆盖 damageExpectation 的 fMin < 0、fMax < 0、f3/f4 极值及 pLow/pHigh 位于 (0,1) 与越界分支。 */
    const negLow = panel({ crit: 1.2, critDamage: -2, attack: 1000 });
    const negHigh = panel({ crit: 1.5, critDamage: -1, attack: 2000 });
    expect(metricMinBound(negLow, negHigh, 'damageExpectation')).toBeLessThan(0);
    expect(metricMaxBound(negLow, negHigh, 'damageExpectation')).toBeLessThan(0);

    const midLow = panel({ crit: 0.2, critDamage: 0.4, attack: 1000 });
    const midHigh = panel({ crit: 0.8, critDamage: 0.6, attack: 2000 });
    expect(metricMinBound(midLow, midHigh, 'damageExpectation')).toBeCloseTo(1000 * 0.52);
    expect(metricMaxBound(midLow, midHigh, 'damageExpectation')).toBeCloseTo(2000 * 0.92);

    /** productMinMax 覆盖负因子让 p3/p4 成为最值的四角比较。 */
    const negBase = panel({ attack: -500, critDamage: -2 });
    const posBase = panel({ attack: 500, critDamage: 3 });
    expect(metricRange(negBase, posBase, 'damage')).toEqual([-1500, 1500]);
  });

  it('productUpperBounds 覆盖非线性和全部线性约束、负御魂禁用、无预计算后缀与额外套装增益', () => {
    const base = panel();
    const normalSlots = [[orderedSoul(1, createPanelBonus({ attack: 486, critDamage: 0.2 }))]];
    const opts: SearchOptions = {
      base,
      extra: emptyBonus,
      metric: 'damage',
      constraints: [
        { metric: 'damage', min: 1000, max: null },
        { metric: 'critDamage', min: 1.5, max: 3.5 },
        { metric: 'effectHit', min: 0.1, max: null },
        { metric: 'effectResist', min: null, max: 0.8 },
      ],
      sets: [],
      mainAttrs: {},
      maxLevel: true,
      sixStarOnly: true,
      unequippedOnly: false,
      excludeInPlan: false,
      limit: 100,
    };
    /** 不传 precomputedRaw 触发内部 suffixRanges；同时覆盖 multiplierUpper 非法与全字段 extraSet 正增量。 */
    const prune = productUpperBounds(normalSlots, opts);
    const raw = suffixRanges([[normalSlots[0][0].bonus]], base);
    expect(prune(0, emptyBonus, raw[0], 999999, Number.NaN)).toBe(false);
    expect(prune(0, emptyBonus, raw[0], 999999, 0.5)).toBe(false);
    const boostedRem = {
      low: emptyBonus,
      high: createPanelBonus({
        attack: 999,
        hp: 999,
        defense: 999,
        speed: 99,
        crit: 1,
        critDamage: 1,
        effectHit: 1,
        effectResist: 1,
        attackRate: 0.5,
        hpRate: 0.5,
        defenseRate: 0.5,
      }),
    };
    expect(prune(0, emptyBonus, boostedRem, 99999999, 1)).toBe(true);

    /** 含负属性御魂时自动禁用乘积上界剪枝，始终返回 false。 */
    const negSlots = [[orderedSoul(1, createPanelBonus({ attack: -10 }))]];
    const disabledPrune = productUpperBounds(negSlots, opts);
    expect(disabledPrune(0, emptyBonus, raw[0], 99999999, 1)).toBe(false);
  });

  it('覆盖增伤倍率上界、暴击精度非有限数/未满暴与阵容交接默认回退', () => {
    expect(resolveKyokotsuOrbs({ kyokotsuOrbs: Number.NaN })).toBe(8);
    expect(resolveKyokotsuOrbs(undefined)).toBe(8);
    const chosen = [
      { soul: { suitId: 300030 } as SoulRecord },
      { soul: { suitId: 300030 } as SoulRecord },
      { soul: { suitId: 300052 } as SoulRecord },
    ];
    const rem = new Map([
      ['300030', 2],
      ['300052', 1],
    ]);
    expect(maxReachableDamageMultiplier(chosen, rem, { kyokotsuOrbs: 6 })).toBeCloseTo(1.54);

    expect(isExactFullCrit(Number.NaN)).toBe(false);
    expect(critPrecisionState(0.5)).toBe('not-full');
    expect(formatCritPrecisionNote(Number.POSITIVE_INFINITY)).toBe('暴击数值无效');
    expect(formatCritPrecisionNote(0.8)).toContain('未满暴');

    const member: LineupHandoffMember = {
      id: 'm1',
      heroName: '阿修罗',
      star: 6,
      level: 40,
      awake: 'awake',
      metric: 'damage',
      sets: [],
      mainAttrs: {},
      constraints: [],
    };
    const searchOpts = handoffMemberToSearchOptions(member, panel());
    expect(searchOpts).toMatchObject({
      maxLevel: true,
      sixStarOnly: false,
      unequippedOnly: false,
      excludeInPlan: false,
      damageBonusMode: 'panel',
    });
    const req = handoffToTeamSearchRequest(
      {
        version: 1,
        createdAt: '2026-01-01T00:00:00Z',
        source: 'manual',
        mode: 'team',
        lineupTitle: '测试',
        members: [member],
        relations: [],
      },
      'snap-1',
      () => panel(),
    );
    expect(req.members[0].options.maxLevel).toBe(true);
  });
});
