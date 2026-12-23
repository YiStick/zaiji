/** @file 验证御魂面板固定值与百分比加成的计算顺序。 */
import { expect, it } from 'vitest';
import { calculatePanel } from '../src/features/soul-calculator/model/panel';

it('百分比加成仅作用于基础值，固定值随后相加', () => {
  /** 使用易于手算的基础面板和加成。 */
  const base = {
    attack: 1000,
    hp: 10000,
    defense: 400,
    speed: 110,
    crit: 0.1,
    critDamage: 1.5,
    effectHit: 0,
    effectResist: 0,
  };
  const bonus = {
    attack: 100,
    hp: 500,
    defense: 20,
    speed: 30,
    crit: 0.2,
    critDamage: 0.4,
    attackRate: 0.5,
    hpRate: 0.25,
    defenseRate: 0.1,
    effectHit: 0,
    effectResist: 0,
  };
  /** 结果中暴击属性保持小数形式，避免重复换算百分比。 */
  const panel = calculatePanel(base, bonus);
  expect(panel.attack).toBe(1600);
  expect(panel.hp).toBe(13000);
  expect(panel.defense).toBeCloseTo(460);
  expect(panel.speed).toBe(140);
  expect(panel.crit).toBeCloseTo(0.3);
  expect(panel.critDamage).toBeCloseTo(1.9);
});
