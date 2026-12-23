/** @file 验证御魂规则方案 schema 的规则组、v1 旧版回退与 v2 仓库校验边界。 */
import { describe, expect, it } from 'vitest';
import {
  MAX_SOUL_RULE_GROUPS,
  validateRuleGroup,
  validateSingleSoulRulePreset,
  validateSoulRulePresetsPayload,
} from '../src/shared/preferences/soul-rule-presets-schema';

/** 构造合法的御魂规则组样例。 */
function makeRuleGroup(id = 'g-1') {
  return {
    id,
    name: '通用破势',
    enabled: true,
    description: '说明',
    setNames: ['破势'],
    slotMainPairs: ['1:攻击'],
    innateStats: [],
    coreSubstats: ['暴击'],
    generalSubstats: ['速度'],
    requiredAllSubstats: [],
    forbiddenSubstats: [],
    minEffectiveScore: 4,
    minEffectiveUpgrades: 2,
    extremeSingleAttr: false,
  };
}

/** 构造合法的 v2 御魂规则方案样例。 */
function makeSoulPreset(id = 'p-1') {
  return {
    id,
    name: '默认方案',
    description: 'desc',
    builtin: false,
    updatedAt: '2026-11-26T00:00:00Z',
    extremeProtection: {
      minSpeed: 16,
      true17Speed: true,
      protectHeadTail: true,
      minSingleAttrUpgrades: 4,
    },
    upgradePolicy: {
      allow2Legs: 'normal',
      allow3Legs: 'full-only',
      minKeepUpgrades: 2,
      excellentUpgrades: 4,
      redundancyCount: 4,
      includeAssist: true,
    },
    groups: [makeRuleGroup()],
  };
}

describe('soul-rule-presets-schema 边界校验', () => {
  it('覆盖规则组流派/层级/代表式神及单方案/方案库各类错误分支', () => {
    expect(() => validateRuleGroup({ ...makeRuleGroup(), archetype: 'INVALID' })).toThrow(
      '流派代码无效',
    );
    expect(() => validateRuleGroup({ ...makeRuleGroup(), ruleTier: 'L9' })).toThrow('层级标识无效');
    expect(() =>
      validateRuleGroup({ ...makeRuleGroup(), heroes: Array.from({ length: 31 }, () => 'h') }),
    ).toThrow('代表式神列表无效');

    expect(() =>
      validateSingleSoulRulePreset({
        ...makeSoulPreset(),
        baseBuiltinId: 'unknown-base',
      }),
    ).toThrow('内置模板编号无效');
    expect(() =>
      validateSingleSoulRulePreset({ ...makeSoulPreset(), disabledGroupIds: [123] }),
    ).toThrow('停用规则编号列表无效');
    expect(() =>
      validateSingleSoulRulePreset({ ...makeSoulPreset(), deletedGroupIds: [123] }),
    ).toThrow('删除规则编号列表无效');
    expect(() =>
      validateSingleSoulRulePreset({
        ...makeSoulPreset(),
        overrideGroups: Array.from({ length: MAX_SOUL_RULE_GROUPS + 1 }, (_, i) =>
          makeRuleGroup(`o-${i}`),
        ),
      }),
    ).toThrow('覆写规则组数量超出上限');
    expect(() =>
      validateSingleSoulRulePreset({
        ...makeSoulPreset(),
        groups: undefined,
      }),
    ).toThrow('必须包含完整规则组列表');

    const legacyBad = { ...makeSoulPreset(), upgradePolicy: undefined, tiers: {} };
    expect(() => validateSingleSoulRulePreset(legacyBad)).toThrow('旧版御魂规则方案策略参数无效');

    expect(() =>
      validateSoulRulePresetsPayload({
        version: 2,
        activeId: 'p-1',
        presets: [makeSoulPreset('p-1'), makeSoulPreset('p-1')],
      }),
    ).toThrow('重复');
    expect(() =>
      validateSoulRulePresetsPayload({
        version: 2,
        activeId: 'absent',
        presets: [makeSoulPreset('p-1')],
      }),
    ).toThrow('不存在');
  });
});
