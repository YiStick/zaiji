/** @file 覆盖多开方案校验、御魂规则方案校验、资源映射与外观归属等纯模型分支。 */
import { describe, expect, it } from 'vitest';
import { appearanceOwnership } from '../src/features/appearance/ownership';
import { buildFragments } from '../src/features/assets/asset-mapping';
import { validateMultiPresetsPayload } from '../src/shared/preferences/multi-presets-schema';
import { validateSingleSoulRulePreset } from '../src/shared/preferences/soul-rule-presets-schema';

/** 构造合法的多开方案基础条目，供逐项篡改测试校验分支。 */
function validMultiPreset() {
  return {
    id: 'preset-1',
    name: '默认多开',
    description: '测试描述',
    pinned: false,
    updatedAt: 1000,
    monitorId: 'mon-1',
    layout: { mode: 'grid', columns: 2, gap: 8 },
    profiles: [],
  };
}

/** 构造合法的御魂规则方案基础条目，供逐项篡改测试校验分支。 */
function validSoulRulePreset() {
  return {
    id: 'rule-1',
    name: '测试方案',
    description: '说明',
    builtin: false,
    updatedAt: '2026-12-01T00:00:00Z',
    extremeProtection: {
      minSpeed: 15,
      true17Speed: true,
      protectHeadTail: true,
      minSingleAttrUpgrades: 4,
    },
    upgradePolicy: {
      allow2Legs: 'never',
      allow3Legs: 'full-only',
      minKeepUpgrades: 2,
      excellentUpgrades: 3,
      redundancyCount: 4,
      includeAssist: true,
    },
    groups: [],
  };
}

describe('共享偏好校验、资产映射与外观默认持有分支', () => {
  it('validateMultiPresetsPayload 覆盖方案条目非对象、空 id、空名、非法布局及超长 profiles', () => {
    const base = { version: 1, activeId: 'preset-1', presets: [validMultiPreset()] };
    expect(() => validateMultiPresetsPayload({ ...base, presets: [null] })).toThrow();
    expect(() =>
      validateMultiPresetsPayload({ ...base, presets: [{ ...validMultiPreset(), id: '   ' }] }),
    ).toThrow();
    expect(() =>
      validateMultiPresetsPayload({ ...base, presets: [{ ...validMultiPreset(), name: '' }] }),
    ).toThrow();
    expect(() =>
      validateMultiPresetsPayload({
        ...base,
        presets: [{ ...validMultiPreset(), layout: { mode: 'invalid' } }],
      }),
    ).toThrow();
    expect(() =>
      validateMultiPresetsPayload({
        ...base,
        presets: [{ ...validMultiPreset(), profiles: 'not-array' }],
      }),
    ).toThrow();
  });

  it('validateSingleSoulRulePreset 覆盖基础字段、极速保护、规则组无效与超上限异常', () => {
    expect(() => validateSingleSoulRulePreset({ ...validSoulRulePreset(), name: '' })).toThrow(
      /基础字段无效/,
    );
    expect(() =>
      validateSingleSoulRulePreset({
        ...validSoulRulePreset(),
        extremeProtection: { minSpeed: -1 },
      }),
    ).toThrow(/极速与单属性保护参数无效/);
    expect(() =>
      validateSingleSoulRulePreset({
        ...validSoulRulePreset(),
        groups: [null],
      }),
    ).toThrow(/规则组结构或参数无效/);
    expect(() =>
      validateSingleSoulRulePreset({
        ...validSoulRulePreset(),
        groups: 'not-array',
      }),
    ).toThrow(/御魂规则组数量不能超过/);
  });

  it('buildFragments 覆盖未知式神回退、按数量降序及同数量按编号升序分支', () => {
    const owned = buildFragments(
      [
        { id: 1002, amount: 5 },
        { id: 1001, amount: 5 },
        { id: 1003, amount: 12 },
      ],
      [
        { heroId: 999999, shardId: 1002, bookId: 2002, required: 50 },
        { heroId: 888888, shardId: 1001, bookId: 2001, required: 50 },
        { heroId: 777777, shardId: 1003, bookId: 2003, required: 50 },
      ],
      {},
    );
    expect(owned).toHaveLength(3);
    expect(owned![0].amount).toBe(12);
    expect(owned![1].id).toBe(1001);
    expect(owned![2].id).toBe(1002);
    expect(owned![1].name).toContain('未知式神');
    expect(owned![1].rarity).toBeNull();
  });

  it('appearanceOwnership 识别默认自带战斗场景 1510000 与 1510002', () => {
    const emptyOwned = new Map<string, { id: number; amount: number }>();
    const ownedBattle = appearanceOwnership(
      {
        id: '1510000',
        kind: 'battle',
        name: '默认结界',
        ownerName: null,
        imageSource: null,
        tags: [],
      },
      emptyOwned,
    );
    const ownedBattle2 = appearanceOwnership(
      {
        id: '1510002',
        kind: 'battle',
        name: '默认庭院战斗',
        ownerName: null,
        imageSource: null,
        tags: [],
      },
      emptyOwned,
    );
    expect(ownedBattle).toBe('owned');
    expect(ownedBattle2).toBe('owned');
  });
});
