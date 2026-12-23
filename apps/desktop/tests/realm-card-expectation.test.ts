/** @file 验证统一星级公式、配方角色与槽位角色推导、跨星/同星目的文案及无臆造概率预期。 */
import { expect, it } from 'vitest';
import { CARD_TYPE } from '../src/features/realm-card-synthesis/model/synthesis-card-types';
import {
  calculateOutcomeStarRange,
  describeStepExpectation,
} from '../src/features/realm-card-synthesis/model/synthesis-expectation';
import { buildSynthesisInventory } from '../src/features/realm-card-synthesis/model/synthesis-inventory';
import { buildSynthesisPlan } from '../src/features/realm-card-synthesis/model/synthesis-plan';
import {
  DEFAULT_SYNTHESIS_PREFERENCES,
  describeProtectionRule,
} from '../src/features/realm-card-synthesis/model/synthesis-preferences';
import {
  classifyStepPurpose,
  describeStepPurpose,
} from '../src/features/realm-card-synthesis/model/synthesis-purpose';
import {
  classifyRecipeRole,
  inferRecipeSlotRoles,
} from '../src/features/realm-card-synthesis/model/synthesis-upgrade-catalog';

it('按平均星级取整 + 2 校验全四档跨星/同星升星与低效配方分类，且文案不含臆造概率', () => {
  expect(calculateOutcomeStarRange([6, 1, 1])).toEqual([6, 6]);
  expect(calculateOutcomeStarRange([5, 3, 3])).toEqual([5, 5]);
  expect(calculateOutcomeStarRange([4, 2, 2])).toEqual([4, 4]);
  expect(calculateOutcomeStarRange([5, 4, 3])).toEqual([5, 6]);
  expect(calculateOutcomeStarRange([5, 4, 4])).toEqual([5, 6]);
  expect(calculateOutcomeStarRange([5, 5, 3])).toEqual([5, 6]);
  expect(calculateOutcomeStarRange([5, 5, 4])).toEqual([5, 6]);
  expect(calculateOutcomeStarRange([5, 5, 5])).toEqual([5, 6]);
  expect(calculateOutcomeStarRange([4, 4, 4])).toEqual([4, 6]);
  expect(calculateOutcomeStarRange([4, 3, 2])).toEqual([4, 5]);
  expect(calculateOutcomeStarRange([4, 3, 3])).toEqual([4, 5]);
  expect(calculateOutcomeStarRange([4, 4, 2])).toEqual([4, 5]);
  expect(calculateOutcomeStarRange([4, 4, 3])).toEqual([4, 5]);
  expect(calculateOutcomeStarRange([3, 3, 3])).toEqual([3, 5]);
  expect(calculateOutcomeStarRange([3, 2, 1])).toEqual([3, 4]);
  expect(calculateOutcomeStarRange([3, 2, 2])).toEqual([3, 4]);
  expect(calculateOutcomeStarRange([3, 3, 1])).toEqual([3, 4]);
  expect(calculateOutcomeStarRange([3, 3, 2])).toEqual([3, 4]);
  expect(calculateOutcomeStarRange([2, 2, 2])).toEqual([2, 4]);
  expect(calculateOutcomeStarRange([2, 1, 1])).toEqual([2, 3]);
  expect(calculateOutcomeStarRange([2, 2, 1])).toEqual([2, 3]);
  expect(calculateOutcomeStarRange([1, 1, 1])).toEqual([1, 3]);

  expect(classifyRecipeRole([6, 1, 1])).toBe('reroll');
  expect(classifyRecipeRole([5, 4, 3])).toBe('upgrade-6');
  expect(classifyRecipeRole([4, 3, 2])).toBe('upgrade-5');
  expect(classifyRecipeRole([3, 2, 1])).toBe('upgrade-4');
  expect(classifyRecipeRole([2, 1, 1])).toBe('upgrade-3');
  expect(classifyRecipeRole([6, 4, 4])).toBe('inefficient');
  expect(classifyRecipeRole([5, 4, 1])).toBe('inefficient');
  expect(classifyRecipeRole([5, 4, 2])).toBe('inefficient');
  expect(inferRecipeSlotRoles([1, 1, 6])).toEqual(['fodder', 'fodder', 'base']);
  expect(inferRecipeSlotRoles([5, 4, 3])).toEqual(['upgrade', 'upgrade', 'upgrade']);

  /** 跨星升星目的文案准确说明跨星省高星，不误说三张同星。 */
  const crossPurpose = describeStepPurpose(
    classifyStepPurpose('upgrade', 'variant', [5, 4, 3]),
    [5, 4, 3],
    DEFAULT_SYNTHESIS_PREFERENCES,
  );
  expect(crossPurpose.label).toBe('省 5 星冲 6 星');
  expect(crossPurpose.detail).not.toContain('同星');

  const samples = [
    describeStepExpectation('variant-reroll', 'variant', [6, 1, 1], DEFAULT_SYNTHESIS_PREFERENCES),
    describeStepExpectation('taiyin-reroll', 'taiyin', [5, 1, 1], DEFAULT_SYNTHESIS_PREFERENCES),
    describeStepExpectation('variant-reroll', 'variant', [4, 3, 3], DEFAULT_SYNTHESIS_PREFERENCES),
    describeStepExpectation(
      'upgrade',
      'variant',
      [5, 4, 4],
      { target: 'taiko', strategy: 'six-star', keepOther: true },
      36,
    ),
    describeStepExpectation(
      'upgrade',
      'taiyin',
      [4, 4, 4],
      { target: 'fish', strategy: 'six-star', keepOther: false },
      5,
    ),
  ];
  for (const item of samples) {
    expect(item.summary).not.toMatch(/%/);
    expect(item.note).not.toMatch(/%/);
  }
  expect(samples[0]).toMatchObject({
    guaranteedVariant: true,
    possibleTypes: [CARD_TYPE.taiko, CARD_TYPE.fish, CARD_TYPE.umbrella],
    targetHitRange: [6, 6],
    otherKeptHitRange: [6, 6],
  });
  expect(samples[1]).toMatchObject({
    guaranteedVariant: false,
    possibleTypes: [CARD_TYPE.taiko, CARD_TYPE.fish, CARD_TYPE.umbrella, CARD_TYPE.taiyin],
  });
  expect(samples[1].note).toContain('无保底变异');
  expect(samples[2].summary).toContain('4–5 星');
  expect(samples[3].note).toContain('最多可试 36 次');
  expect(samples[3].note).toContain('跨星组合保底 5 星');
  expect(samples[4]).toMatchObject({ targetHitRange: [5, 6], otherKeptHitRange: null });
});

it('槽位代表卡优先展示有库存的常规变异耗材，再按数量补特殊卡并排除未持有卡', () => {
  const stock = buildSynthesisInventory([
    { uid: 'g1', itemId: 200406 },
    { uid: 'g2', itemId: 200406 },
    { uid: 'g3', itemId: 200406 },
    { uid: 'u1', itemId: 200016 },
    { uid: 'f1', itemId: 200021 },
    { uid: 'l1', itemId: 200401 },
    { uid: 'l2', itemId: 200401 },
  ]);
  if (!stock) throw new Error('测试库存缺失');
  const plan = buildSynthesisPlan(stock, DEFAULT_SYNTHESIS_PREFERENCES);
  expect(plan.steps).toHaveLength(1);
  const [step] = plan.steps;
  expect(step).toMatchObject({
    order: 1,
    purpose: 'reroll-variant-high',
    purposeLabel: '保 6 星洗太鼓',
    times: 1,
    maxTimes: 1,
  });
  expect(step.slots[0]).toMatchObject({
    index: 1,
    role: 'base',
    star: 6,
    previewTypes: [CARD_TYPE.umbrella, 9],
  });
  expect(step.slots[1]).toMatchObject({
    index: 2,
    role: 'fodder',
    star: 1,
    previewTypes: [CARD_TYPE.fish, 9],
  });
  expect(step.slots[0].ownedTypes).toEqual([
    { type: CARD_TYPE.umbrella, name: '伞室内', count: 1 },
    { type: 9, name: '鬼火烧', count: 3 },
  ]);
});

it('留用保护说明随两级目标和双保开关准确同步', () => {
  expect(describeProtectionRule(DEFAULT_SYNTHESIS_PREFERENCES)).toMatchObject({
    taikoFloor: 4,
    fishFloor: 5,
    primaryLabel: '4–6 星太鼓',
    otherLabel: '5–6 星斗鱼',
  });
  expect(
    describeProtectionRule({ target: 'fish', strategy: 'six-star', keepOther: false }),
  ).toMatchObject({
    taikoFloor: null,
    fishFloor: 5,
    summary: '仅留用 5–6 星斗鱼，5–6 星太鼓可作材料（4 星参与冲 6）',
  });
});
