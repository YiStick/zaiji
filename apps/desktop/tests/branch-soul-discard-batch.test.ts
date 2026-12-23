/** @file 补齐御魂整理筛选排序、同款冗余校验与批次复核边界分支覆盖。 */
import { describe, expect, it } from 'vitest';
import type { AccountSnapshot, SoulRecord } from '../src/shared/types/account-types';
import {
  applySameKindRedundancy,
  verifyRuleBatchRows,
} from '../src/features/soul-discard/model/rule-preset-batch';
import { createBuiltinRulePresets } from '../src/features/soul-discard/model/rule-preset-builtins';
import type { RuleEvaluationRow } from '../src/features/soul-discard/model/rule-preset-engine';
import {
  defaultRuleDiscardFilters,
  filterRuleRows,
} from '../src/features/soul-discard/model/rule-preset-filter';

describe('soul-discard 筛选排序与同款冗余/批次校验分支覆盖', () => {
  it('rule-preset-filter 与 rule-preset-batch 覆盖关键词匹配、空值排序、首领同款键与方案占位校验', () => {
    const soulInPlan: SoulRecord = {
      uid: 'in-plan',
      suitId: 300052,
      name: '荒骷髅',
      equipId: 110006,
      strongLevel: 15,
      inHero: false,
      inPlan: undefined,
      baseAttrs: { attackAdditionVal: 486 },
      randomAttrs: { speedAdditionVal: 5.5 },
    };
    const rowA = {
      uid: 'in-plan',
      soul: soulInPlan,
      setName: '荒骷髅',
      suitId: 300052,
      position: null,
      mainAttr: null,
      innateAttr: null,
      status: 'candidate',
      discardCategory: 'moderate',
      effectiveUpgrades: null,
      bestGroupId: null,
      bestGroupName: '爆发组',
      bestArchetype: 'crit_burst',
      bestArchetypeName: null,
      bestHeroes: ['须佐之男'],
    } as unknown as RuleEvaluationRow;
    const rowB = {
      ...rowA,
      uid: 'b-boss',
      position: 1,
      mainAttr: 'attackAdditionVal',
      effectiveUpgrades: 3,
      status: 'keep',
      protectionReason: null,
      bestArchetype: null,
    } as unknown as RuleEvaluationRow;
    const rowC = { ...rowA, uid: 'x2', effectiveUpgrades: 2 };

    expect(filterRuleRows([rowA], { ...defaultRuleDiscardFilters, query: '荒骷髅' })).toHaveLength(
      1,
    );
    expect(filterRuleRows([rowA], { ...defaultRuleDiscardFilters, query: '爆发组' })).toHaveLength(
      1,
    );
    expect(
      filterRuleRows([rowA], { ...defaultRuleDiscardFilters, query: 'crit_burst' }),
    ).toHaveLength(1);
    for (const sort of ['upgrades-asc', 'upgrades-desc', 'severity'] as const) {
      expect(filterRuleRows([rowA, rowC], { ...defaultRuleDiscardFilters, sort })).toHaveLength(2);
    }

    const preset = createBuiltinRulePresets()[0];
    applySameKindRedundancy([rowA, rowB], preset);
    expect(rowB.excellentSameKindCount).toBe(0);

    const snap = {
      souls: [soulInPlan],
      soul_plans: [{ index: 1, uids: ['in-plan'] }],
      team_presets: {
        teams: [
          { id: 't1', name: 'd1', loadouts: { h1: { source: 'preset', uids: ['in-plan'] } } },
        ],
      },
    } as unknown as AccountSnapshot;
    const check = verifyRuleBatchRows(snap, [rowA], ['in-plan'], [rowA]);
    expect(check.ready).toBe(false);
    expect(check.reasons.some((r) => r.includes('未读全'))).toBe(true);
    expect(verifyRuleBatchRows({} as AccountSnapshot, [], [], []).ready).toBe(false);
  });
});
