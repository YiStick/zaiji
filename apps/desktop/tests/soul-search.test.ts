/** @file 验证套装要求、属性限制与搜索截断的计算边界。 */
import { expect, it } from 'vitest';
import type { SearchOptions } from '../src/features/soul-calculator/model/search';
import { emptyBonus, searchSouls } from '../src/features/soul-calculator/model/search';
import type { SoulRecord } from '../src/shared/types/account-types';

/** 六个位置各两件，A 套速度较低，B 套速度较高。 */
const souls: SoulRecord[] = Array.from({ length: 6 }, (_, slot) =>
  ['A', 'B'].map((suit, index) => ({
    uid: `${slot}-${suit}`,
    equipId: (11 + slot) * 10000 + 6,
    suitId: suit,
    strongLevel: 15,
    baseAttrs: { speedAdditionVal: index ? 10 : 1 },
    randomAttrs: {},
  })),
).flat();
/** 以速度为目标的基础测试配置。 */
const options: SearchOptions = {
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
  metric: 'speed',
  constraints: [],
  sets: [{ id: 'A', count: 4 }],
  mainAttrs: {},
  maxLevel: true,
  limit: 1000,
};

it('满足四件套要求，并从可用组合中选择最高速度', () => {
  const result = searchSouls(souls, options);
  expect(result.truncated).toBe(false);
  expect(result.result?.panel.speed).toBe(124);
  expect(result.result?.pieces.filter((piece) => piece.suitId === 'A')).toHaveLength(4);
});

it('属性下限会排除不达标的方案，缺失数据不会当作零', () => {
  const incomplete = { ...souls[0], baseAttrs: null };
  const result = searchSouls([...souls, incomplete], {
    ...options,
    constraints: [{ metric: 'speed', min: 125, max: null }],
  });
  expect(result.result).toBeNull();
  expect(result.incomplete).toBe(1);
});

it('未检查完全部组合时标记截断', () => {
  const result = searchSouls(souls, { ...options, sets: [], limit: 1 });
  expect(result.checked).toBe(1);
  expect(result.truncated).toBe(true);
});
