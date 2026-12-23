/** @file 覆盖满级整理 v2 评估器的 P1 极值保护、P2 范围匹配与按套装索引构建。 */
import { describe, expect, it } from 'vitest';
import type { SoulRecord } from '../src/shared/types/account-types';
import {
  checkExtremeProtection,
  groupMatchesScope,
  indexGroupsBySet,
} from '../src/features/soul-discard/model/rule-preset-evaluator';
import type {
  SoulRuleGroup,
  SoulRulePreset,
} from '../src/features/soul-discard/model/rule-preset-types';
import type { SoulRollProfile } from '../src/features/soul-discard/model/soul-substat-metrics';

/** 构造测试用规则方案。@returns 规则方案对象。 */
function makePreset(): SoulRulePreset {
  return {
    id: 'p-test',
    name: '测试方案',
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
    innateStats: ['attackAdditionRate'],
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

/** 构造强化剖面。@param hitCount 有效强化次数。@returns 强化剖面。 */
function makeProfile(hitCount: number): SoulRollProfile {
  return {
    initialLegs: 4,
    maxPossibleUpgrades: 5,
    totalEvents: 9,
    substats: [
      {
        attrKey: 'critRateAdditionVal',
        upgradeCount: hitCount,
        totalCount: 1 + hitCount,
        value: 0.14,
      },
    ],
  };
}

describe('rule-preset-evaluator 极值保护、范围匹配与索引', () => {
  it('checkExtremeProtection 覆盖真 17、极速线、速度头、命抗尾与单属性极限强化', () => {
    const preset = makePreset();
    const prof = makeProfile(2);
    const s17: SoulRecord = { uid: 's1', randomAttrs: { speedAdditionVal: 17.2 } };
    const s15: SoulRecord = { uid: 's2', randomAttrs: { speedAdditionVal: 15.3 } };
    const s14: SoulRecord = { uid: 's3', randomAttrs: { speedAdditionVal: 14.5 } };
    const sLow: SoulRecord = { uid: 's4', randomAttrs: { speedAdditionVal: 2 } };
    expect(checkExtremeProtection(s17, prof, 1, 'attackAdditionVal', preset)).toContain('真 17');
    expect(checkExtremeProtection(s15, prof, 1, 'attackAdditionVal', preset)).toContain('极速保护');
    expect(checkExtremeProtection(s14, prof, 2, 'speedAdditionVal', preset)).toContain('速度头');
    expect(checkExtremeProtection(s14, prof, 4, 'debuffEnhance', preset)).toContain('命/抗尾');
    expect(checkExtremeProtection(sLow, makeProfile(4), 1, 'attackAdditionVal', preset)).toContain(
      '单属性极限强化',
    );
    expect(checkExtremeProtection(sLow, prof, 1, 'attackAdditionVal', preset)).toBeNull();
  });

  it('groupMatchesScope 与 indexGroupsBySet 覆盖禁用、套装、号位主属性、固有属性与全局组', () => {
    const group = makeGroup();
    const disabled = makeGroup({ enabled: false });
    expect(groupMatchesScope(disabled, '狂骨', 1, 'attackAdditionVal', 'attackAdditionRate')).toBe(
      false,
    );
    expect(groupMatchesScope(group, '破势', 1, 'attackAdditionVal', 'attackAdditionRate')).toBe(
      false,
    );
    expect(groupMatchesScope(group, '狂骨', 2, 'speedAdditionVal', 'attackAdditionRate')).toBe(
      false,
    );
    expect(groupMatchesScope(group, '狂骨', 1, 'attackAdditionVal', 'maxHpAdditionRate')).toBe(
      false,
    );
    expect(groupMatchesScope(group, '狂骨', 1, 'attackAdditionVal', 'attackAdditionRate')).toBe(
      true,
    );

    const idx = indexGroupsBySet([
      group,
      makeGroup({ id: 'g-all', setNames: [] }),
      makeGroup({ id: 'g-off', enabled: false }),
    ]);
    expect(idx.bySet.get('狂骨')).toHaveLength(1);
    expect(idx.globalGroups).toHaveLength(1);
  });
});
