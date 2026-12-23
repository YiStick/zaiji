/** @file 对照完整穷举验证属性界限剪枝不会改变最优结果。 */
import { expect, it } from 'vitest';
import type { SearchOptions } from '../src/features/soul-calculator/model/search';
import { emptyBonus, searchSouls } from '../src/features/soul-calculator/model/search';
import type { SoulRecord } from '../src/shared/types/account-types';

/** 已知基础面板和可复现的候选。 */
const base = {
  attack: 2000,
  hp: 10000,
  defense: 400,
  speed: 100,
  crit: 0.1,
  critDamage: 1.5,
  effectHit: 0,
  effectResist: 0,
};

it('攻击上界按同一御魂的固定攻击和百分比加成一起计算', () => {
  /** 每件御魂只提供固定攻击或百分比攻击，每个位置最多提升 100。 */
  const candidates: SoulRecord[] = Array.from({ length: 6 }, (_, slot) =>
    [0, 1].map((index) => ({
      uid: `${slot}-${index}`,
      equipId: (slot + 11) * 10000 + 6,
      strongLevel: 15,
      baseAttrs: {},
      randomAttrs: index === 0 ? { attackAdditionVal: 100 } : { attackAdditionRate: 0.05 },
    })),
  ).flat();
  const options: SearchOptions = {
    base,
    extra: emptyBonus,
    metric: 'attack',
    constraints: [{ metric: 'attack', min: 2601, max: null }],
    sets: [],
    mainAttrs: {},
    maxLevel: true,
    limit: 100000,
  };
  expect(searchSouls(candidates, options).checked).toBe(0);
  const boundary = searchSouls(candidates, {
    ...options,
    constraints: [{ metric: 'attack', min: 2600, max: null }],
  });
  expect(boundary.result?.panel.attack).toBe(2600);
  expect(boundary.truncated).toBe(false);
});

it('只合并同位置同套装的等属性御魂，保留不同套装以满足套装条件', () => {
  /** A 和 B 属性相同，但 B 必须保留才能满足套装限制。 */
  const candidates: SoulRecord[] = Array.from({ length: 6 }, (_, slot) =>
    ['A', 'A', 'B'].map((suit, index) => ({
      uid: `${slot}-${index}`,
      equipId: (slot + 11) * 10000 + 6,
      suitId: suit,
      strongLevel: 15,
      baseAttrs: {},
      randomAttrs: { speedAdditionVal: 10 },
    })),
  ).flat();
  const options: SearchOptions = {
    base,
    extra: emptyBonus,
    metric: 'speed',
    constraints: [],
    sets: [{ id: 'B', count: 4 }],
    mainAttrs: {},
    maxLevel: true,
    limit: 100000,
  };
  const result = searchSouls(candidates, options);
  expect(result.result?.pieces.filter((soul) => soul.suitId === 'B').length).toBeGreaterThanOrEqual(
    4,
  );
  expect(result.result?.value).toBe(160);
  expect(result.truncated).toBe(false);
});

it('大量搜索分支受上限约束并报告真实进度', () => {
  /** 负额外属性关闭界限剪枝，产生足够多的搜索分支。 */
  const candidates: SoulRecord[] = Array.from({ length: 6 }, (_, slot) =>
    Array.from({ length: 110 }, (_, index) => ({
      uid: `${slot}-${index}`,
      equipId: (slot + 11) * 10000 + 6,
      suitId: index === 109 ? 'A' : 'B',
      strongLevel: 15,
      baseAttrs: {},
      randomAttrs: { speedAdditionVal: index },
    })),
  ).flat();
  const options: SearchOptions = {
    base,
    extra: { ...emptyBonus, attack: -1 },
    metric: 'speed',
    constraints: [],
    sets: [],
    mainAttrs: {},
    maxLevel: true,
    limit: 1000000,
  };
  let lastVisited = 0;
  const result = searchSouls(candidates, options, (visited) => {
    lastVisited = visited;
  });
  expect(result.checked).toBeLessThan(1000000);
  expect(result.truncated).toBe(true);
  expect(lastVisited).toBeGreaterThan(990000);
});
