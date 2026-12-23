/** @file 覆盖御魂弃置平安志导入截断、评估仲裁排序、批次复核、固有属性与强化剖面边界。 */
import { describe, expect, it } from 'vitest';
import {
  applySameKindRedundancy,
  verifyRuleBatchRows,
} from '../src/features/soul-discard/model/rule-preset-batch';
import { defaultRulePresetsStore } from '../src/features/soul-discard/model/rule-preset-builtins';
import type { RuleEvaluationRow } from '../src/features/soul-discard/model/rule-preset-engine';
import {
  checkExtremeProtection,
  compareGroupEvaluations,
} from '../src/features/soul-discard/model/rule-preset-evaluator';
import type { GroupEvaluation } from '../src/features/soul-discard/model/rule-preset-evaluator';
import { convertPingAnZhiPreset } from '../src/features/soul-discard/model/rule-preset-pinganzhi';
import { discardUseValue } from '../src/features/soul-discard/model/soul-kind';
import { extractSoulRollProfile } from '../src/features/soul-discard/model/soul-substat-metrics';
import type { AccountSnapshot, SoulRecord } from '../src/shared/types/account-types';

describe('soul-discard 平安志导入、评估仲裁、批次复核与属性提取边界', () => {
  it('convertPingAnZhiPreset 覆盖缺 scoring、普通标签、超上限截断与默认标题', () => {
    const manyRules = Array.from({ length: 610 }, (_, i) => ({
      id: `r-${i}`,
      name: `规则${i}`,
      rawLabel: '普通标签说明',
      selector: { setIds: ['破势'] },
      scoring: i === 0 ? null : { coreAttributes: ['speedAdditionVal'] },
    }));
    const imported = convertPingAnZhiPreset({ rules: manyRules });
    expect(imported.preset.name).toBe('平安志导入方案');
    expect(imported.warnings.some((w) => w.includes('已截断'))).toBe(true);
  });

  it('evaluator 命抗尾保护/仲裁排序、batch 冗余与方案中复核、soul-kind 与 substat-metrics 边界', () => {
    const preset = defaultRulePresetsStore().presets[0];
    const tailSoul = {
      uid: 't1',
      suitId: 300052,
      singleAttr: 0.08,
      randomAttrs: { speedAdditionVal: 15.5, debuffEnhance: Number.NaN },
    } as unknown as SoulRecord;
    const prot = checkExtremeProtection(
      tailSoul,
      { initialLegs: 4, maxPossibleUpgrades: 5, totalEvents: 9, substats: [] },
      4,
      'debuffEnhance',
      {
        ...preset,
        extremeProtection: { ...preset.extremeProtection, minSpeed: 16, protectHeadTail: true },
      },
    );
    expect(prot).toContain('四号位命/抗尾保护');

    const baseEval = {
      group: { ...preset.groups[0], extremeSingleAttr: false, ruleTier: 'L2' },
      evalResult: {
        effectiveUpgrades: 3,
        wastedUpgrades: 2,
        coreUpgrades: 3,
        effectiveScore: 6,
        hasForbiddenUpgrade: false,
      },
      passed: true,
      failReason: null,
      failCategory: null,
      strong: false,
      mainStatStrongMatch: true,
    } as unknown as GroupEvaluation;
    expect(
      compareGroupEvaluations(
        { ...baseEval, group: { ...baseEval.group, extremeSingleAttr: true } },
        baseEval,
      ),
    ).toBe(1);
    expect(compareGroupEvaluations(baseEval, { ...baseEval, mainStatStrongMatch: false })).toBe(-1);
    expect(compareGroupEvaluations({ ...baseEval, mainStatStrongMatch: false }, baseEval)).toBe(1);

    expect(
      discardUseValue(
        { suitId: 300030, randomAttrs: null } as unknown as SoulRecord,
        'speedAdditionVal',
      ),
    ).toBe(0);
    expect(
      discardUseValue(
        {
          suitId: 300052,
          singleAttr: 0.08,
          randomAttrs: { attackAdditionRate: Number.NaN },
        } as unknown as SoulRecord,
        'attackAdditionRate',
      ),
    ).toBeGreaterThanOrEqual(0);
    expect(
      extractSoulRollProfile(
        { randomAttrs: null, randomAttrRolls: null } as unknown as SoulRecord,
        null,
      ),
    ).toBeNull();
    expect(
      extractSoulRollProfile(
        {
          randomAttrs: { speedAdditionVal: Number.NaN },
          randomAttrRolls: Array.from({ length: 6 }, () => ['speedAdditionVal', 2.5]),
        } as unknown as SoulRecord,
        null,
      ),
    ).toBeNull();

    const soul = { uid: 'p1', inPlan: true } as SoulRecord;
    const row = {
      uid: 'p1',
      soul,
      status: 'candidate',
      suitName: '破势',
      position: 1,
      mainAttrKey: 'attackAdditionVal',
      effectiveUpgrades: undefined,
      reasons: [],
    } as unknown as RuleEvaluationRow;
    applySameKindRedundancy([row], preset);
    const verified = verifyRuleBatchRows(
      {
        souls: [soul],
        soul_plans: [{ index: 1, name: 'A', uids: ['p1'], bindings: null }],
      } as unknown as AccountSnapshot,
      [row],
      ['p1'],
      [row],
    );
    expect(verified.reasons.some((r) => r.includes('方案中'))).toBe(true);
  });
});
