/** @file 验证目标建议、六星限制和提交校验边界。 */
import { expect, it } from 'vitest';
import { recommendedMainAttrs } from '../src/features/soul-calculator/model/target-presets';
import { validateOptions } from '../src/features/soul-calculator/model/validate-options';
import { countMissingSoulData } from '../src/features/soul-calculator/model/soul-data-check';
import { prepareSearchCandidates } from '../src/features/soul-calculator/model/search-candidates';
import { scatterInventory, scatterOptions } from './soul-scatter-fixture';

it('输出目标联动二四六主属性，单属性目标只约束实际存在的主属性位置', () => {
  expect(recommendedMainAttrs('damage')[2]).toEqual(['attackAdditionRate']);
  expect(recommendedMainAttrs('healing')[4]).toEqual(['maxHpAdditionRate']);
  expect(recommendedMainAttrs('defenseDamage')[4]).toEqual(['defenseAdditionRate']);
  for (const metric of ['attack', 'hp', 'defense'] as const)
    expect(recommendedMainAttrs(metric)[6]).toHaveLength(1);
  expect(recommendedMainAttrs('speed')).toEqual({ 2: ['speedAdditionVal'] });
  expect(recommendedMainAttrs('crit')).toEqual({ 6: ['critRateAdditionVal'] });
  expect(recommendedMainAttrs('critDamage')).toEqual({ 6: ['critPowerAdditionVal'] });
  expect(recommendedMainAttrs('effectHit')).toEqual({ 4: ['debuffEnhance'] });
  expect(recommendedMainAttrs('effectResist')).toEqual({ 4: ['debuffResist'] });
});

it('仅六星排除五星及未知星级，包括不在范围内的缺失首领属性', () => {
  const six = scatterInventory(1);
  const five = six.map((soul) => ({
    ...soul,
    uid: 'five-' + soul.uid,
    equipId: soul.equipId! - 1,
  }));
  const unknown = { ...six[0], uid: 'unknown', equipId: 123, suitId: 300052 };
  const options = { ...scatterOptions, sixStarOnly: true };
  const pools = prepareSearchCandidates([...six, ...five, unknown], options, true);
  expect(pools.slots.flat()).toHaveLength(six.length);
  expect(countMissingSoulData([{ ...five[0], suitId: 300052 }], options)).toBe(0);
  expect(
    countMissingSoulData([{ ...five[0], suitId: 300052 }], { ...options, sixStarOnly: false }),
  ).toBe(1);
});

it('非法输入不提交，散件数量不附带套装限制', () => {
  expect(validateOptions(scatterOptions, [{ id: '', direction: '散件', count: 4 }])).toBe('');
  expect(validateOptions(scatterOptions, [{ id: '', direction: '攻击套', count: 4 }])).toContain(
    '具体御魂',
  );
  expect(
    validateOptions(
      {
        ...scatterOptions,
        sets: [
          { id: '1', count: 4 },
          { id: '1', count: 4 },
        ],
      },
      [],
    ),
  ).toContain('不能重复');
  expect(
    validateOptions(
      {
        ...scatterOptions,
        constraints: [scatterOptions.constraints[0], scatterOptions.constraints[0]],
      },
      [],
    ),
  ).toContain('只能设置一条');
  expect(
    validateOptions({ ...scatterOptions, constraints: [{ metric: 'crit', min: 2, max: 1 }] }, []),
  ).toContain('下限');
  expect(
    validateOptions({ ...scatterOptions, base: { ...scatterOptions.base, hp: 0 } }, []),
  ).toContain('基础面板');
  expect(
    validateOptions({ ...scatterOptions, extra: { ...scatterOptions.extra, attack: -1 } }, []),
  ).toContain('非负数');
});
