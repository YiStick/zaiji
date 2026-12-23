/** @file 验证结构手数只消费合法事件，不估算、补零或混入主属性。 */
import { expect, it } from 'vitest';
import { structureScores } from '../src/features/soul-discard/model/structure-score';
import { discardSoul } from './soul-discard-fixture';

it('生成事件计入一手，固定主属性与副属性固定值不混入攻暴主分', () => {
  /** soul 的暴伤两次事件为两手，速度只有一次；主攻击不参与。 */
  const scores = structureScores(discardSoul());
  expect(scores).toMatchObject({ attack: 2, fastAttack: 3, speed: 1, maxDamage: 2, maxHp: 0 });
});

it.each([
  { randomAttrRolls: null },
  { randomAttrRolls: [] },
  { randomAttrRolls: [['speedAdditionVal', 0]] },
  { randomAttrs: { speedAdditionVal: NaN } },
  { randomAttrs: { unknown: 0.5 } },
  { strongLevel: 12 },
])('资料不完整时保持未知：%j', (change) => {
  expect(structureScores({ ...discardSoul(), ...change })).toBeNull();
});

it('主副同名不拒绝真实记录，主属性数值不会重复计分', () => {
  expect(
    structureScores({ ...discardSoul(), baseAttrs: { critPowerAdditionVal: 0.89 } })?.attack,
  ).toBe(2);
});

it('原始记录完整匹配时兼容实际读取的三词条满级品', () => {
  /** soul 保留八次真实事件和三种副属性，不补造第四条。 */
  const soul = {
    ...discardSoul(),
    randomAttrs: { critRateAdditionVal: 0.06, critPowerAdditionVal: 0.18, debuffEnhance: 0.04 },
    randomAttrRolls: [
      ['critRateAdditionVal', 0.9],
      ['critRateAdditionVal', 0.95],
      ...Array.from({ length: 5 }, () => ['critPowerAdditionVal', 0.9]),
      ['debuffEnhance', 0.9],
    ],
  };
  expect(structureScores(soul)?.attack).toBe(7);
});

it('拒绝无限数值、负系数、属性丢失、未知事件及超过五次提升', () => {
  /** base 固定当前完整实例；invalid 保留不同的数据损坏方式。 */
  const base = discardSoul();
  const invalid = [
    { ...base, randomAttrs: { ...base.randomAttrs, speedAdditionVal: Infinity } },
    { ...base, randomAttrRolls: Array.from({ length: 10 }, () => ['speedAdditionVal', 1]) },
    { ...base, randomAttrRolls: [['unknown', 1], ...(base.randomAttrRolls as unknown[]).slice(1)] },
    {
      ...base,
      randomAttrRolls: [['speedAdditionVal', -1], ...(base.randomAttrRolls as unknown[]).slice(1)],
    },
    { ...base, randomAttrRolls: Array.from({ length: 8 }, () => ['speedAdditionVal', 1]) },
  ];
  for (const soul of invalid) expect(structureScores(soul)).toBeNull();
});
