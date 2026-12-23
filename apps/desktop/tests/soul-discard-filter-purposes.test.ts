/** @file 覆盖满级整理多维筛选排序、评分用途文案与博主方案时效差值工具。 */
import { describe, expect, it } from 'vitest';
import { daysBetweenIsoDates } from '../src/features/soul-discard/model/creator-publication';
import type { RuleEvaluationRow } from '../src/features/soul-discard/model/rule-preset-engine';
import {
  defaultRuleDiscardFilters,
  filterRuleRows,
  ruleFilterError,
} from '../src/features/soul-discard/model/rule-preset-filter';
import { scorePurposeDescription } from '../src/features/soul-discard/model/score-purposes';

/** 构造用于测试多维筛选与排序的满级整理候选行。@param uid 实例号。@param overrides 局部覆写。@returns 候选行。 */
function makeRow(uid: string, overrides?: Partial<RuleEvaluationRow>): RuleEvaluationRow {
  return {
    uid,
    soul: { uid, randomAttrs: { speedAdditionVal: 5 } },
    setName: '狂骨',
    position: 1,
    mainAttr: 'attackAdditionVal',
    innateAttr: null,
    initialLegs: 4,
    effectiveUpgrades: 2,
    status: 'candidate',
    discardCategory: 'strong',
    bestGroupId: 'g1',
    bestGroupName: '输出组',
    bestArchetype: 'A1',
    bestArchetypeName: '纯攻暴爆',
    bestHeroes: ['阿修罗'],
    reason: '未达标',
    ...overrides,
  } as unknown as RuleEvaluationRow;
}

describe('满级整理筛选排序、评分用途与时效工具', () => {
  it('ruleFilterError 与 filterRuleRows 覆盖输入校验、多维过滤、联合检索与四种排序', () => {
    expect(ruleFilterError({ ...defaultRuleDiscardFilters, position: '9' })).toContain('号位');
    expect(
      ruleFilterError({ ...defaultRuleDiscardFilters, effectiveUpgrades: '8' as never }),
    ).toContain('有效强化次数');

    const rows = [
      makeRow('r1', { effectiveUpgrades: 1, discardCategory: 'strong', position: 1 }),
      makeRow('r2', {
        effectiveUpgrades: 3,
        discardCategory: 'moderate',
        position: 2,
        mainAttr: 'speedAdditionVal',
        innateAttr: { key: 'attackAdditionRate', text: '攻击加成', value: 0.08 },
        initialLegs: 3,
        bestGroupId: 'g2',
        bestArchetype: 'A2',
        bestHeroes: ['天照'],
        soul: { uid: 'r2', randomAttrs: { speedAdditionVal: 14 } },
      }),
      makeRow('r3', { status: 'keep' }),
    ];

    expect(filterRuleRows(rows, { ...defaultRuleDiscardFilters, query: '天照' })).toHaveLength(1);
    expect(filterRuleRows(rows, { ...defaultRuleDiscardFilters, query: '纯攻暴爆' })).toHaveLength(
      2,
    );
    expect(filterRuleRows(rows, { ...defaultRuleDiscardFilters, query: '速度' })).toHaveLength(1);
    expect(
      filterRuleRows(rows, { ...defaultRuleDiscardFilters, severity: 'moderate' }),
    ).toHaveLength(1);
    expect(filterRuleRows(rows, { ...defaultRuleDiscardFilters, position: '2' })).toHaveLength(1);
    expect(filterRuleRows(rows, { ...defaultRuleDiscardFilters, initialLegs: '3' })).toHaveLength(
      1,
    );
    expect(
      filterRuleRows(rows, { ...defaultRuleDiscardFilters, effectiveUpgrades: '3' }),
    ).toHaveLength(1);
    expect(
      filterRuleRows(rows, { ...defaultRuleDiscardFilters, mainAttr: 'speedAdditionVal' }),
    ).toHaveLength(1);
    expect(
      filterRuleRows(rows, { ...defaultRuleDiscardFilters, innateStat: 'attackAdditionRate' }),
    ).toHaveLength(1);
    expect(filterRuleRows(rows, { ...defaultRuleDiscardFilters, archetype: 'A2' })).toHaveLength(1);
    expect(filterRuleRows(rows, { ...defaultRuleDiscardFilters, groupId: 'g2' })).toHaveLength(1);
    expect(filterRuleRows(rows, defaultRuleDiscardFilters, ['r1'])).toHaveLength(1);

    expect(
      filterRuleRows(rows, { ...defaultRuleDiscardFilters, sort: 'upgrades-desc' })[0].uid,
    ).toBe('r2');
    expect(
      filterRuleRows(rows, { ...defaultRuleDiscardFilters, sort: 'upgrades-asc' })[0].uid,
    ).toBe('r1');
    expect(filterRuleRows(rows, { ...defaultRuleDiscardFilters, sort: 'speed-desc' })[0].uid).toBe(
      'r2',
    );
    expect(filterRuleRows(rows, { ...defaultRuleDiscardFilters, position: '9' })).toEqual([]);
  });

  it('scorePurposeDescription 与 daysBetweenIsoDates 覆盖有效及未知输入', () => {
    expect(scorePurposeDescription('best')).toContain('最高分');
    expect(scorePurposeDescription('speed')).toContain('极速');
    expect(scorePurposeDescription('unknown-purpose')).toBe('评分用途未知');
    expect(daysBetweenIsoDates('2026-11-01', '2026-11-11')).toBe(10);
    expect(Number.isNaN(daysBetweenIsoDates('bad', '2026-11-11'))).toBe(true);
  });
});
