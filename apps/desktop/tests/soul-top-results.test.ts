/** @file 对照独立枚举验证前二十套的排序、数量、约束和实例身份，不依赖界面舍入。 */
import { expect, it } from 'vitest';
import type { SoulRecord } from '../src/shared/types/account-types';
import { emptyBonus, searchSouls } from '../src/features/soul-calculator/model/search';
import type { SearchOptions } from '../src/features/soul-calculator/model/search-types';

/** 已知裸面板和搜索输入，速度只与单件速度相加。 */
const options: SearchOptions = {
  base: {
    attack: 100,
    hp: 100,
    defense: 100,
    speed: 100,
    crit: 0,
    critDamage: 1.5,
    effectHit: 0,
    effectResist: 0,
  },
  extra: emptyBonus,
  metric: 'speed',
  constraints: [],
  sets: [],
  mainAttrs: {},
  maxLevel: true,
  limit: 100000,
  resultLimit: 20,
};

/** 建立可独立核算的库存。@param equal 是否使用等属性不同实例。@returns 六个位置各两件。 */
function inventory(equal = false): SoulRecord[] {
  return Array.from({ length: 6 }, (_, slot) =>
    [0, 1].map((index) => ({
      uid: `${slot}-${index}`,
      equipId: (slot + 11) * 10000 + 6,
      suitId: 'A',
      strongLevel: 15,
      baseAttrs: {},
      randomAttrs: { speedAdditionVal: equal ? 0 : index * 2 ** slot },
    })),
  ).flat();
}

it('与六十四种完整枚举的前二十名一致，不按最高分提前丢弃次优方案', () => {
  /** 二进制权重生成 100 至 163 的全部速度，作为不调用搜索器的独立参考。 */
  const expected = Array.from({ length: 64 }, (_, value) => 100 + value)
    .sort((a, b) => b - a)
    .slice(0, 20);
  const outcome = searchSouls(inventory(), options);
  expect(outcome.results?.map((entry) => entry.value)).toEqual(expected);
  expect(outcome.result).toBe(outcome.results?.[0]);
  expect(outcome.results?.every((entry) => entry.pieces.length === 6)).toBe(true);
  expect(outcome.truncated).toBe(false);
});

it('目标上限仍参与过滤，二十条排名只包含满足完整约束的方案', () => {
  const outcome = searchSouls(inventory(), {
    ...options,
    constraints: [{ metric: 'speed', min: 110, max: 130 }],
  });
  expect(outcome.results?.map((entry) => entry.value)).toEqual(
    Array.from({ length: 20 }, (_, index) => 130 - index),
  );
});

it('等属性的不同实例可以构成二十套，同一 uid 的重复输入不重复产生同一方案', () => {
  const pieces = inventory(true);
  const outcome = searchSouls([...pieces, { ...pieces[0] }], options);
  const identities =
    outcome.results?.map((entry) => entry.pieces.map((piece) => piece.uid).join('/')) ?? [];
  expect(identities).toHaveLength(20);
  expect(new Set(identities).size).toBe(20);
  expect(outcome.results?.every((entry) => entry.value === 100)).toBe(true);
  expect(outcome.truncated).toBe(false);
});

it('不足二十套不补空结果，搜索截断时保留明确标记', () => {
  const pieces = inventory().filter((piece) => String(piece.uid).endsWith('-0'));
  const single = searchSouls(pieces, options);
  expect(single.results).toHaveLength(1);
  expect(single.truncated).toBe(false);
  const limited = searchSouls(inventory(), { ...options, limit: 1 });
  expect(limited.results).toHaveLength(1);
  expect(limited.truncated).toBe(true);
  expect(searchSouls([], options).results).toEqual([]);
});

it('固定四加二配方保留全部十五种套装位置安排', () => {
  const pieces = inventory().map((piece, index) => ({ ...piece, suitId: index % 2 ? 'B' : 'A' }));
  const outcome = searchSouls(pieces, {
    ...options,
    sets: [
      { id: 'A', count: 4 },
      { id: 'B', count: 2 },
    ],
  });
  expect(outcome.results).toHaveLength(15);
  expect(
    outcome.results?.every(
      (entry) => entry.pieces.filter((piece) => piece.suitId === 'A').length === 4,
    ),
  ).toBe(true);
  const values = outcome.results?.map((entry) => entry.value) ?? [];
  expect(values).toEqual([...values].sort((a, b) => b - a));
  expect(outcome.truncated).toBe(false);
});
