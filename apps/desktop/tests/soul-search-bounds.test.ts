/** @file 对照完整穷举验证属性界限剪枝不会改变最优结果。 */
import { expect, it } from 'vitest';
import type { PanelBonus } from '../src/features/soul-calculator/model/panel';
import { calculatePanel } from '../src/features/soul-calculator/model/panel';
import type { Metric, SearchOptions } from '../src/features/soul-calculator/model/search';
import {
  emptyBonus,
  metricValue,
  searchSouls,
  soulBonus,
} from '../src/features/soul-calculator/model/search';
import type { SoulRecord } from '../src/shared/types/account-types';

/** 根据固定种子生成可复现的模拟御魂属性。 */
let seed = 20261031;
/** @returns 0 到 1 之间的确定性数字。 */
function random(): number {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
}
/** 每个位置三件，带有随机攻击、暴击、暴伤与两类套装。 */
const slots: SoulRecord[][] = Array.from({ length: 6 }, (_, slot) =>
  Array.from({ length: 3 }, (_, index) => ({
    uid: `${slot}-${index}`,
    equipId: (slot + 11) * 10000 + 6,
    suitId: index === 0 ? 'A' : 'B',
    strongLevel: 15,
    baseAttrs: { attackAdditionVal: Math.round(random() * 100) },
    randomAttrs: {
      attackAdditionRate: random() * 0.3,
      critRateAdditionVal: random() * 0.25,
      critPowerAdditionVal: random() * 0.4,
      speedAdditionVal: random() * 20,
    },
  })),
);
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
/**
 * 独立穷举全部组合，作为剪枝算法的对照。
 * @param options 输入条件。
 * @returns 满足条件的最高值；没有满足条件的组合时为空。
 */
function bruteForce(options: SearchOptions): number | null {
  let best: number | null = null;
  /**
   * 穷举每个位置，直到六件齐全后检查条件。
   * @param pieces 已选择的御魂。
   * @returns 无返回值。
   */
  function visit(pieces: SoulRecord[]): void {
    if (pieces.length < 6) {
      for (const soul of slots[pieces.length]) visit([...pieces, soul]);
      return;
    }
    if (
      options.sets.some(
        (set) => pieces.filter((soul) => String(soul.suitId) === set.id).length < set.count,
      )
    )
      return;
    const total = { ...options.extra };
    for (const soul of pieces) {
      const bonus = soulBonus(soul)!;
      for (const key of Object.keys(total) as (keyof PanelBonus)[]) total[key] += bonus[key];
    }
    const panel = calculatePanel(options.base, total);
    if (
      options.constraints.some(
        (rule) =>
          (rule.min != null && metricValue(panel, rule.metric) < rule.min) ||
          (rule.max != null && metricValue(panel, rule.metric) > rule.max),
      )
    )
      return;
    const value = metricValue(panel, options.metric);
    if (best == null || value > best) best = value;
  }
  visit([]);
  return best;
}

it('在多指标、上下限、套装与负额外属性情况下与完整穷举一致', () => {
  const metrics: Metric[] = ['attack', 'speed', 'crit', 'critDamage', 'damage', 'healing'];
  for (const metric of metrics)
    for (const extraAttack of [0, -50]) {
      const options: SearchOptions = {
        base,
        extra: { ...emptyBonus, attack: extraAttack },
        metric,
        constraints: [
          { metric: 'crit', min: 0.35, max: 0.9 },
          { metric: 'speed', min: 120, max: 195 },
        ],
        sets: [{ id: 'A', count: 2 }],
        mainAttrs: {},
        maxLevel: true,
        limit: 100000,
      };
      const expected = bruteForce(options);
      const actual = searchSouls(slots.flat(), options);
      expect(actual.truncated).toBe(false);
      expect(actual.result?.value ?? null).toBe(expected);
    }
});

it('后续御魂即使取最大速度也追不上当前方案时跳过分支', () => {
  /** 每个位置按速度从高到低排列，完整穷举需要检查 5 的六次方组。 */
  const candidates: SoulRecord[] = Array.from({ length: 6 }, (_, slot) =>
    Array.from({ length: 5 }, (_, index) => ({
      uid: `${slot}-${index}`,
      equipId: (slot + 11) * 10000 + 6,
      strongLevel: 15,
      baseAttrs: {},
      randomAttrs: { speedAdditionVal: 20 - index },
    })),
  ).flat();
  const options: SearchOptions = {
    base,
    extra: emptyBonus,
    metric: 'speed',
    constraints: [],
    sets: [],
    mainAttrs: {},
    maxLevel: true,
    limit: 100000,
  };
  const result = searchSouls(candidates, options);
  expect(result.result?.value).toBe(220);
  expect(result.checked).toBeLessThan(5 ** 6);
  expect(result.truncated).toBe(false);
});

it('速度下限超过库存上界时剪枝，等于上界时保留可行方案', () => {
  /** 每个位置都有两种速度，六个位置的最大速度增量之和为 120。 */
  const candidates: SoulRecord[] = Array.from({ length: 6 }, (_, slot) =>
    [19, 20].map((speed, index) => ({
      uid: `${slot}-${index}`,
      equipId: (slot + 11) * 10000 + 6,
      strongLevel: 15,
      baseAttrs: {},
      randomAttrs: { speedAdditionVal: speed },
    })),
  ).flat();
  const options: SearchOptions = {
    base,
    extra: emptyBonus,
    metric: 'attack',
    constraints: [{ metric: 'speed', min: 220.01, max: null }],
    sets: [],
    mainAttrs: {},
    maxLevel: true,
    limit: 100000,
  };
  const impossible = searchSouls(candidates, options);
  expect(impossible.checked).toBe(0);
  expect(impossible.result).toBeNull();
  const boundary = searchSouls(candidates, {
    ...options,
    constraints: [{ metric: 'speed', min: 220, max: null }],
  });
  expect(boundary.result?.panel.speed).toBe(220);
  expect(boundary.truncated).toBe(false);
});
