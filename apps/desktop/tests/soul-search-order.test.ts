/** @file 验证大量低质量候选排在前面时仍能优先找到真实可行配装。 */
import { expect, it } from 'vitest';
import type { SearchOptions } from '../src/features/soul-calculator/model/search';
import { emptyBonus, searchSouls } from '../src/features/soul-calculator/model/search';
import type { SoulRecord } from '../src/shared/types/account-types';

it('高暴击候选在库存末尾时仍可找到满足满暴的六件御魂', () => {
  /** 每个位置有 999 件低暴击御魂，高暴击御魂排在最后。 */
  const souls: SoulRecord[] = Array.from({ length: 6 }, (_, slot) =>
    Array.from({ length: 1000 }, (_, index) => ({
      uid: `${slot}-${index}`,
      equipId: (slot + 11) * 10000 + 6,
      strongLevel: 15,
      baseAttrs: { attackAdditionVal: index },
      randomAttrs: { critRateAdditionVal: index === 999 ? 0.16 : 0.001 },
    })),
  ).flat();
  const options: SearchOptions = {
    base: {
      attack: 2000,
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
    constraints: [{ metric: 'crit', min: 1, max: null }],
    sets: [],
    mainAttrs: {},
    maxLevel: true,
    limit: 1000000,
  };
  const result = searchSouls(souls, options);
  expect(result.result?.pieces).toHaveLength(6);
  expect(result.result?.panel.crit).toBeGreaterThanOrEqual(1);
  expect(
    result.result?.pieces.every((soul) => soul.randomAttrs?.critRateAdditionVal === 0.16),
  ).toBe(true);
  expect(result.checked).toBeGreaterThan(0);
});

it('四加二套装要求下不会浪费搜索预算在不相关套装上', () => {
  /** 每个位置的无关御魂远多于指定套装，并且目标分更高。 */
  const souls: SoulRecord[] = Array.from({ length: 6 }, (_, slot) =>
    Array.from({ length: 500 }, (_, index) => ({
      uid: `${slot}-${index}`,
      equipId: (slot + 11) * 10000 + 6,
      strongLevel: 15,
      suitId: index === 499 ? (slot < 4 ? 'A' : 'B') : 'C',
      baseAttrs: { attackAdditionVal: index === 499 ? 1 : 100 + index },
      randomAttrs: {},
    })),
  ).flat();
  const options: SearchOptions = {
    base: {
      attack: 2000,
      hp: 10000,
      defense: 400,
      speed: 100,
      crit: 0.1,
      critDamage: 1.5,
      effectHit: 0,
      effectResist: 0,
    },
    extra: emptyBonus,
    metric: 'attack',
    constraints: [],
    sets: [
      { id: 'A', count: 4 },
      { id: 'B', count: 2 },
    ],
    mainAttrs: {},
    maxLevel: true,
    limit: 1000000,
  };
  const result = searchSouls(souls, options);
  expect(result.truncated).toBe(false);
  expect(result.result?.pieces.filter((soul) => soul.suitId === 'A')).toHaveLength(4);
  expect(result.result?.pieces.filter((soul) => soul.suitId === 'B')).toHaveLength(2);
});
