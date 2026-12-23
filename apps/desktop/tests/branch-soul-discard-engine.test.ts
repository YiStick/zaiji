/** @file 补齐御魂整理规则引擎、JSON 迁移与副属性极限裁决的分支覆盖。 */
import { describe, expect, it } from 'vitest';
import type { AccountSnapshot, SoulRecord } from '../src/shared/types/account-types';
import { createBuiltinRulePresets } from '../src/features/soul-discard/model/rule-preset-builtins';
import { analyzeWithRulePreset } from '../src/features/soul-discard/model/rule-preset-engine';
import {
  migrateLegacyPresetPolicy,
  parseImportedRulePreset,
} from '../src/features/soul-discard/model/rule-preset-json';
import {
  evaluateSubstatsForKeys,
  extractSoulRollProfile,
} from '../src/features/soul-discard/model/soul-substat-metrics';

/** 构造带原始强化事件的满级御魂。@param patch 覆写字段。@returns 满级御魂样本。 */
function makeMaxSoul(patch: Partial<SoulRecord>): SoulRecord {
  const rolls: [string, number][] = [
    ['speedAdditionVal', 2.7],
    ['critRateAdditionVal', 0.027],
    ['critPowerAdditionVal', 0.04],
    ['defenseAdditionVal', 15],
    ['speedAdditionVal', 2.8],
    ['critRateAdditionVal', 0.026],
    ['critRateAdditionVal', 0.027],
    ['defenseAdditionVal', 15],
    ['defenseAdditionVal', 15],
  ];
  return {
    uid: 'bs-1',
    suitId: 300048,
    name: '狂骨',
    equipId: 110006,
    strongLevel: 15,
    inHero: false,
    inPlan: false,
    baseAttrs: { attackAdditionVal: 486 },
    randomAttrs: {
      speedAdditionVal: 5.5,
      critRateAdditionVal: 0.08,
      critPowerAdditionVal: 0.04,
      defenseAdditionVal: 45,
    },
    randomAttrRolls: rolls,
    ...patch,
  };
}

describe('soul-discard 引擎、JSON 与副属性裁决分支覆盖', () => {
  it('rule-preset-engine 覆盖未知套装/空主属性/无匹配规则组与极值保护无流派分支', () => {
    const emptyPreset = { ...createBuiltinRulePresets()[0], groups: [] };
    const noBase = makeMaxSoul({
      uid: 'u-nobase',
      suitId: 999999,
      name: undefined,
      baseAttrs: undefined,
    });
    const noGroup = makeMaxSoul({ uid: 'u-nogroup', suitId: 300048 });
    const fastSpd = makeMaxSoul({
      uid: 'u-fast',
      suitId: 300048,
      randomAttrs: {
        speedAdditionVal: 17.5,
        critRateAdditionVal: 0.03,
        critPowerAdditionVal: 0.04,
        defenseAdditionVal: 15,
      },
      randomAttrRolls: [
        ['speedAdditionVal', 3],
        ['critRateAdditionVal', 0.03],
        ['critPowerAdditionVal', 0.04],
        ['defenseAdditionVal', 15],
        ['speedAdditionVal', 3],
        ['speedAdditionVal', 3],
        ['speedAdditionVal', 3],
        ['speedAdditionVal', 2.8],
        ['speedAdditionVal', 2.7],
      ],
    });
    const { rows } = analyzeWithRulePreset(
      { souls: [noBase, noGroup, fastSpd] } as unknown as AccountSnapshot,
      emptyPreset,
    );
    expect(rows).toHaveLength(3);
    expect(rows[0]?.setName).toBe('未知御魂');
    expect(rows[0]?.mainAttr).toBeNull();
    expect(rows[1]?.bestGroupId).toBeNull();
    expect(rows[1]?.failReason).toContain('无匹配流派规则');
    expect(rows[2]?.status).toBe('keep');
    expect(rows[2]?.substats).toEqual([]);
  });

  it('rule-preset-json 覆盖 v1 迁移、非对象顶层报错与缺省字段回退', () => {
    expect(() => parseImportedRulePreset('[]')).toThrow('顶层必须为对象');
    expect(migrateLegacyPresetPolicy({ crippledPolicy: null }).allow2Legs).toBe('never');
    expect(
      migrateLegacyPresetPolicy({
        crippledPolicy: { legs2RequireFullCore: false, legs3MaxWasted: 0 },
      }).allow3Legs,
    ).toBe('never');
    expect(
      migrateLegacyPresetPolicy({ crippledPolicy: { legs3MaxWasted: 2 } }).redundancyCount,
    ).toBe(5);

    const v1Base = createBuiltinRulePresets()[0];
    const v1Tiers = { discardBelow: 3, observeBelow: 4, keepFrom: 5, excellentFrom: 7 };
    const v1Crippled = {
      legs2RequireFullCore: false,
      legs3MaxWasted: 2,
      legs4MinEffectiveUpgrades: 3,
    };
    const v1Preview = parseImportedRulePreset(
      JSON.stringify({
        format: 'zaiji-soul-rule-preset',
        version: 1,
        preset: {
          id: 'old-v1',
          name: '旧版方案',
          description: '',
          builtin: false,
          updatedAt: '2026-12-01T00:00:00Z',
          extremeProtection: v1Base.extremeProtection,
          groups: [],
          tiers: v1Tiers,
          crippledPolicy: v1Crippled,
        },
      }),
    );
    expect(v1Preview.summary.warnings[0]).toContain('v1');
    expect(v1Preview.preset.description).toBe('');
    expect(v1Preview.preset.baseBuiltinId).toBeUndefined();

    const v2Preview = parseImportedRulePreset(
      JSON.stringify({
        format: 'zaiji-soul-rule-preset',
        version: 2,
        preset: {
          id: 'v2-min',
          name: '最小v2',
          description: '',
          builtin: false,
          updatedAt: '2026-12-01T00:00:00Z',
          extremeProtection: v1Base.extremeProtection,
          groups: [],
          tiers: v1Tiers,
          crippledPolicy: v1Crippled,
        },
      }),
    );
    expect(v2Preview.preset.groups).toEqual([]);
  });

  it('soul-substat-metrics 覆盖非合法腿数与单属性极限平手核心词条优先分支', () => {
    const shortRolls = makeMaxSoul({
      randomAttrRolls: Array.from(
        { length: 6 },
        () => ['speedAdditionVal', 2.7] as [string, number],
      ),
    });
    expect(extractSoulRollProfile(shortRolls)).toBeNull();

    const tieProfile = {
      initialLegs: 4 as const,
      maxPossibleUpgrades: 5,
      totalEvents: 9,
      substats: [
        { attrKey: 'attackAdditionRate', value: 0.08, totalCount: 3, upgradeCount: 2 },
        { attrKey: 'critRateAdditionVal', value: 0.08, totalCount: 3, upgradeCount: 2 },
        { attrKey: 'speedAdditionVal', value: 11, totalCount: 4, upgradeCount: 3 },
      ],
    };
    const r1 = evaluateSubstatsForKeys(
      tieProfile,
      ['attackAdditionRate', 'critRateAdditionVal'],
      ['critRateAdditionVal'],
      [],
      true,
    );
    expect(r1.effectiveUpgrades).toBe(2);
    const r2 = evaluateSubstatsForKeys(
      tieProfile,
      ['attackAdditionRate', 'speedAdditionVal'],
      ['attackAdditionRate'],
      [],
      true,
    );
    expect(r2.effectiveUpgrades).toBe(3);
  });
});
