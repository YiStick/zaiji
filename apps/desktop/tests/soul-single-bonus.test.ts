/** @file 验证首领御魂单件属性映射与缺失数据处理。 */
import { expect, it } from 'vitest';
import { emptyBonus, searchSouls, soulBonus } from '../src/features/soul-calculator/model/search';
import type { SoulRecord } from '../src/shared/types/account-types';

/** 有主副属性、尚未指定固有属性的首领御魂。 */
const soul: SoulRecord = {
  uid: 'boss',
  equipId: 110006,
  suitId: 300052,
  strongLevel: 15,
  baseAttrs: { attackAdditionVal: 486 },
  randomAttrs: {},
};

it('使用游戏配置将编号映射到各单件属性，主属性不会重复计入', () => {
  const cases = [
    ['attackRate', 0.08],
    ['hpRate', 0.08],
    ['defenseRate', 0.16],
    ['crit', 0.08],
    ['effectHit', 0.08],
    ['effectResist', 0.08],
  ] as const;
  for (const [index, [key, expected]] of cases.entries()) {
    const bonus = soulBonus({ ...soul, singleAttr: index + 1 });
    expect(bonus?.[key]).toBe(expected);
    expect(bonus?.attack).toBe(486);
  }
  expect(soulBonus(soul)).toBeNull();
  expect(soulBonus({ ...soul, singleAttr: 99 })).toBeNull();
});

it('旧快照缺少首领固有属性时跳过该件，而不是错误地算作零', () => {
  const souls = Array.from({ length: 6 }, (_, index) => ({
    ...soul,
    uid: String(index),
    equipId: (index + 11) * 10000 + 6,
  }));
  const result = searchSouls(souls, {
    base: {
      attack: 1000,
      hp: 10000,
      defense: 400,
      speed: 100,
      crit: 0.1,
      critDamage: 1.5,
      effectHit: 0,
      effectResist: 0,
    },
    extra: emptyBonus,
    metric: 'damage',
    constraints: [],
    sets: [],
    mainAttrs: {},
    maxLevel: true,
    limit: 1000,
  });
  expect(result.result).toBeNull();
  expect(result.incomplete).toBe(6);
});

it('主副属性相同但固有属性不同的首领御魂不会合并', () => {
  /** 前五个位置为普通御魂，六号位有两件主副属性相同的首领御魂。 */
  const souls: SoulRecord[] = Array.from({ length: 5 }, (_, index) => ({
    uid: String(index),
    equipId: (index + 11) * 10000 + 6,
    suitId: 300030,
    strongLevel: 15,
    baseAttrs: {},
    randomAttrs: {},
  }));
  souls.push({ ...soul, uid: 'attack', equipId: 160006, singleAttr: 1, baseAttrs: {} });
  souls.push({ ...soul, uid: 'crit', equipId: 160006, singleAttr: 4, baseAttrs: {} });
  const result = searchSouls(souls, {
    base: {
      attack: 1000,
      hp: 10000,
      defense: 400,
      speed: 100,
      crit: 0.8,
      critDamage: 1.5,
      effectHit: 0,
      effectResist: 0,
    },
    extra: emptyBonus,
    metric: 'damage',
    constraints: [{ metric: 'crit', min: 1, max: null }],
    sets: [],
    mainAttrs: {},
    maxLevel: true,
    limit: 1000,
  });
  expect(result.result?.pieces[5].uid).toBe('crit');
  expect(result.result?.panel.crit).toBeCloseTo(1.03);
});
