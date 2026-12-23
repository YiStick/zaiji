/** @file 覆盖满级整理 v2 评估器的 P3 三档腿数规则与 6 级展示仲裁排序。 */
import { describe, expect, it } from 'vitest';
import type { SoulRecord } from '../src/shared/types/account-types';
import {
  compareGroupEvaluations,
  evaluateSoulAgainstGroup,
} from '../src/features/soul-discard/model/rule-preset-evaluator';
import type {
  SoulRuleGroup,
  SoulRulePreset,
} from '../src/features/soul-discard/model/rule-preset-types';
import type { SoulRollProfile } from '../src/features/soul-discard/model/soul-substat-metrics';

/** 构造测试用规则方案。@param policy 强化档位覆写。@returns 规则方案对象。 */
function makePreset(policy?: Partial<SoulRulePreset['upgradePolicy']>): SoulRulePreset {
  return {
    id: 'p-tier',
    name: '分档测试',
    description: '测试',
    builtin: false,
    updatedAt: '2026-11-30T00:00:00Z',
    extremeProtection: {
      true17Speed: true,
      minSpeed: 15,
      protectHeadTail: true,
      minSingleAttrUpgrades: 4,
    },
    upgradePolicy: {
      allow2Legs: 'never',
      allow3Legs: 'full-only',
      minKeepUpgrades: 4,
      excellentUpgrades: 5,
      redundancyCount: 3,
      includeAssist: false,
      ...policy,
    },
    groups: [],
  };
}

/** 构造测试用规则组。@param overrides 局部覆写。@returns 规则组对象。 */
function makeGroup(overrides?: Partial<SoulRuleGroup>): SoulRuleGroup {
  return {
    id: 'g1',
    name: '输出通用',
    enabled: true,
    description: '测试规则',
    setNames: ['狂骨'],
    slotMainPairs: [{ slot: 1, main: 'attackAdditionVal' }],
    innateStats: [],
    coreSubstats: ['critRateAdditionVal', 'critPowerAdditionVal'],
    generalSubstats: ['attackAdditionRate'],
    forbiddenSubstats: ['defenseAdditionVal'],
    requiredAllSubstats: [],
    minEffectiveScore: 6,
    minEffectiveUpgrades: 4,
    extremeSingleAttr: false,
    ruleTier: 'L1',
    ...overrides,
  };
}

/** 构造强化剖面。@param legs 初始腿数。@param hitCount 有效强化次数。@param forbidden 是否命中排除副属性。@returns 强化剖面。 */
function makeProfile(legs: 2 | 3 | 4, hitCount: number, forbidden = false): SoulRollProfile {
  const wasted = 5 - hitCount;
  return {
    initialLegs: legs,
    maxPossibleUpgrades: 5,
    totalEvents: 9,
    substats: [
      {
        attrKey: 'critRateAdditionVal',
        upgradeCount: hitCount,
        totalCount: 1 + hitCount,
        value: 0.14,
      },
      {
        attrKey: forbidden ? 'defenseAdditionVal' : 'maxHpAdditionVal',
        upgradeCount: wasted,
        totalCount: 1 + wasted,
        value: 120,
      },
    ],
  };
}

describe('rule-preset-evaluator 三档分档评估与 6 级仲裁', () => {
  it('evaluateSoulAgainstGroup 覆盖必含词条、排除属性与 2/3/4 腿全部允许策略', () => {
    const soul: SoulRecord = { uid: 'e1', randomAttrs: { critRateAdditionVal: 0.14 } };
    const group = makeGroup();
    const evalOne = (
      legs: 2 | 3 | 4,
      hits: number,
      policy?: Partial<SoulRulePreset['upgradePolicy']>,
      g = group,
      forb = false,
    ) =>
      evaluateSoulAgainstGroup(
        soul,
        makeProfile(legs, hits, forb),
        'attackAdditionVal',
        g,
        makePreset(policy),
      );

    expect(
      evalOne(4, 4, undefined, makeGroup({ requiredAllSubstats: ['speedAdditionVal'] })).failReason,
    ).toContain('缺少必含词条组合');
    expect(evalOne(4, 3, undefined, group, true).failReason).toContain('排除副属性');
    expect([
      evalOne(2, 5, { allow2Legs: 'never' }).failCategory,
      evalOne(2, 3, { allow2Legs: 'full-only' }).failCategory,
      evalOne(2, 2, { allow2Legs: 'normal' }).failCategory,
      evalOne(3, 5, { allow3Legs: 'never' }).failCategory,
      evalOne(3, 4, { allow3Legs: 'full-only' }).failCategory,
      evalOne(3, 2, { allow3Legs: 'normal' }).failCategory,
      evalOne(4, 3).failCategory,
    ]).toEqual(['moderate', 'strong', 'strong', 'moderate', 'moderate', 'strong', 'moderate']);
  });

  it('compareGroupEvaluations 覆盖 passed、effectiveUpgrades、extremeSingleAttr 与 tierRank 仲裁', () => {
    const soul: SoulRecord = { uid: 'e2', randomAttrs: { critRateAdditionVal: 0.14 } };
    const p5 = makeProfile(4, 5);
    const passL1 = evaluateSoulAgainstGroup(
      soul,
      p5,
      'attackAdditionRate',
      makeGroup({ ruleTier: 'L1' }),
      makePreset(),
    );
    const passL3 = evaluateSoulAgainstGroup(
      soul,
      p5,
      'attackAdditionVal',
      makeGroup({ ruleTier: 'L3' }),
      makePreset(),
    );
    const extreme = evaluateSoulAgainstGroup(
      soul,
      p5,
      'attackAdditionVal',
      makeGroup({ extremeSingleAttr: true, minEffectiveUpgrades: 4 }),
      makePreset(),
    );
    const failed = evaluateSoulAgainstGroup(
      soul,
      makeProfile(4, 2),
      'attackAdditionVal',
      makeGroup(),
      makePreset(),
    );
    expect(compareGroupEvaluations(passL1, failed)).toBeLessThan(0);
    expect(compareGroupEvaluations(passL1, extreme)).toBeLessThan(0);
    expect(compareGroupEvaluations(passL1, passL3)).toBeLessThan(0);
  });
});
