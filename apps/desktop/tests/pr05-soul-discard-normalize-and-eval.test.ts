// @vitest-environment jsdom
/** @file PR-05 算法与持久化双极回归测试：验证旧版 v1 规则归一化、冷启动往返、平安志未知套装拦截、2腿核心全中与载荷上限。 */
import { beforeEach, describe, expect, it } from 'vitest';
import { clampUpgradePolicyPatch } from '../src/features/soul-discard/components/RulePolicyPanel';
import {
  DEFAULT_UPGRADE_POLICY,
  createBuiltinRulePresets,
} from '../src/features/soul-discard/model/rule-preset-builtins';
import { analyzeWithRulePreset } from '../src/features/soul-discard/model/rule-preset-engine';
import { evaluateSoulAgainstGroup } from '../src/features/soul-discard/model/rule-preset-evaluator';
import { parseImportedRulePreset } from '../src/features/soul-discard/model/rule-preset-json';
import { convertPingAnZhiPreset } from '../src/features/soul-discard/model/rule-preset-pinganzhi';
import { SOUL_RULE_PRESETS_KEY } from '../src/features/soul-discard/model/rule-preset-types';
import {
  MAX_ENCODED_SCHEME_PAYLOAD_CHARS,
  decodeSchemePayloadSummary,
} from '../src/features/soul-discard/model/scheme-payload-summary';
import {
  loadSoulRulePresetsStore,
  saveSoulRulePresetsStore,
} from '../src/features/soul-discard/services/rule-presets-storage';
import { validateClientSetting } from '../src/shared/preferences/client-settings-schema';
import {
  normalizeSoulAttrKey,
  normalizeSoulRuleGroup,
} from '../src/shared/preferences/soul-rule-group-normalizer';
import type { AccountSnapshot, SoulRecord } from '../src/shared/types/account-types';
import { simulateColdRestart } from './helpers/simulate-cold-restart';

describe('PR-05 旧版 v1 规则归一化、平安志未知套装防护、2腿全中核心与载荷上限', () => {
  beforeEach(() => localStorage.clear());

  it('H-06: normalizeSoulRuleGroup 将 18~20 字符旧版 slot:attr 与中文属性归一化并支撑冷启动往返与引擎匹配', async () => {
    for (const proto of ['toString', 'constructor', '__proto__', 'valueOf']) {
      expect(normalizeSoulAttrKey(proto)).toBeNull();
    }
    const base = createBuiltinRulePresets()[0]!;
    expect(
      normalizeSoulRuleGroup({ ...base.groups[0]!, innateStats: ['攻击加成'] }).innateStats,
    ).toEqual(['attackAdditionRate']);
    const legacyGroup = {
      ...base.groups[0]!,
      id: 'g-legacy',
      setNames: ['破势'],
      slotMainPairs: ['2:attackAdditionRate', '6:critPowerAdditionVal', '4:攻击加成'],
      innateStats: [],
      coreSubstats: ['暴击', '暴击伤害'],
      generalSubstats: ['攻击加成', '暴击'],
      requiredAllSubstats: ['暴击'],
      forbiddenSubstats: ['效果抵抗'],
    };
    const legacyStore = {
      version: 1,
      activeId: 'v1-custom',
      presets: [
        {
          id: 'v1-custom',
          name: '旧版输出规则',
          description: '',
          builtin: false,
          updatedAt: '2026-11-20T00:00:00.000Z',
          tiers: { discardBelow: 5, observeBelow: 6, keepFrom: 7, excellentFrom: 8 },
          crippledPolicy: {
            legs2RequireFullCore: true,
            legs3MaxWasted: 1,
            legs4MinEffectiveUpgrades: 3,
          },
          extremeProtection: base.extremeProtection,
          groups: [legacyGroup],
        },
      ],
    };
    const rawJson = JSON.stringify(legacyStore);
    expect(() => validateClientSetting(SOUL_RULE_PRESETS_KEY, rawJson)).not.toThrow();
    localStorage.setItem(SOUL_RULE_PRESETS_KEY, rawJson);

    const loaded = loadSoulRulePresetsStore();
    const migratedPreset = loaded.presets.find((p) => p.id === 'v1-custom')!;
    const group = migratedPreset.groups[0]!;
    expect(group.slotMainPairs.map((p) => `${p.slot}:${p.main}`)).toEqual([
      '2:attackAdditionRate',
      '6:critPowerAdditionVal',
      '4:attackAdditionRate',
    ]);
    expect([group.coreSubstats, group.generalSubstats]).toEqual([
      ['critRateAdditionVal', 'critPowerAdditionVal'],
      ['attackAdditionRate'],
    ]);

    const rolls: [string, number][] = [
      ...Array.from({ length: 4 }, (): [string, number] => ['critRateAdditionVal', 0.03]),
      ...Array.from({ length: 3 }, (): [string, number] => ['critPowerAdditionVal', 0.04]),
      ['attackAdditionVal', 24],
      ['maxHpAdditionVal', 110],
    ];
    const gradSoul: SoulRecord = {
      uid: 'grad-2',
      suitId: 300030,
      equipId: 120006,
      strongLevel: 15,
      inPlan: false,
      baseAttrs: { attackAdditionRate: 0.55 },
      randomAttrs: {
        critRateAdditionVal: 0.12,
        critPowerAdditionVal: 0.12,
        attackAdditionVal: 24,
        maxHpAdditionVal: 110,
      },
      randomAttrRolls: rolls,
    };
    const snap: AccountSnapshot = {
      name: '测试',
      captured_at: '2026-12-28T00:00:00Z',
      souls: [gradSoul],
    };
    const analyzed = analyzeWithRulePreset(snap, migratedPreset);
    expect([analyzed.rows[0]?.status, analyzed.rows[0]?.matchedGroupIds]).toEqual([
      'keep',
      ['g-legacy'],
    ]);

    await saveSoulRulePresetsStore(loaded);
    await simulateColdRestart();
    const reloaded = loadSoulRulePresetsStore().presets.find((p) => p.id === 'v1-custom')!;
    expect(reloaded.groups[0]?.slotMainPairs[0]).toEqual({ slot: 2, main: 'attackAdditionRate' });

    const bad = structuredClone(legacyStore);
    bad.presets[0]!.groups[0]!.slotMainPairs = ['2:unknownGarbageAttr'];
    expect(() => validateClientSetting(SOUL_RULE_PRESETS_KEY, JSON.stringify(bad))).toThrow();
  });

  it('M-21: 平安志未知御魂套装规则跳过并告警（严禁退化为 78 套通配），且阈值支持双向钳制', () => {
    const r1 = {
      id: 'r1',
      selector: { setIds: ['未收录幻世御魂'] },
      scoring: { coreAttributes: ['crit_rate'] },
    };
    const r2 = {
      id: 'r2',
      selector: { setIds: ['破势'] },
      scoring: { coreAttributes: ['crit_rate'] },
    };
    const mixed = parseImportedRulePreset(
      JSON.stringify({ format: 'yys-rule-preset', rules: [r1, r2] }),
    );
    expect([mixed.preset.groups.map((g) => g.setNames), mixed.summary.setCount]).toEqual([
      [['破势']],
      1,
    ]);
    expect(mixed.summary.warnings.some((w) => w.includes('未收录御魂套装'))).toBe(true);
    expect(() => convertPingAnZhiPreset({ rules: [r1] })).toThrow('已阻断退化为全套装通配');

    const raised = clampUpgradePolicyPatch(DEFAULT_UPGRADE_POLICY, { minKeepUpgrades: 5 });
    expect([raised.minKeepUpgrades, raised.excellentUpgrades]).toEqual([5, 5]);
    const lowered = clampUpgradePolicyPatch(raised, { excellentUpgrades: 2 });
    expect([lowered.minKeepUpgrades, lowered.excellentUpgrades]).toEqual([2, 2]);
  });

  it('L-12: allow2Legs=full-only 要求全中核心属性（歪一般属性不放行），且二维码载荷超长前置阻断', async () => {
    const basePreset = createBuiltinRulePresets()[2]!;
    const group = normalizeSoulRuleGroup({
      ...basePreset.groups[0]!,
      coreSubstats: ['critRateAdditionVal'],
      generalSubstats: ['attackAdditionRate'],
    });
    const soul: SoulRecord = { uid: 's2', randomAttrs: { critRateAdditionVal: 0.06 } };
    const mkSub = (c: number, g: number) => ({
      initialLegs: 2 as const,
      maxPossibleUpgrades: 3,
      totalEvents: 7,
      substats: [
        { attrKey: 'critRateAdditionVal', value: 0.06, totalCount: 1 + c, upgradeCount: c },
        { attrKey: 'attackAdditionRate', value: 0.06, totalCount: 1 + g, upgradeCount: g },
      ],
    });
    const generalHit = evaluateSoulAgainstGroup(
      soul,
      mkSub(1, 2),
      'attackAdditionVal',
      group,
      basePreset,
    );
    expect([generalHit.passed, generalHit.failReason?.includes('未全中核心')]).toEqual([
      false,
      true,
    ]);
    expect(
      evaluateSoulAgainstGroup(soul, mkSub(3, 0), 'attackAdditionVal', group, basePreset).passed,
    ).toBe(true);
    await expect(
      decodeSchemePayloadSummary(`eN${'A'.repeat(MAX_ENCODED_SCHEME_PAYLOAD_CHARS)}`),
    ).rejects.toThrow('安全上限');
  });
});
