/** @file 验证结界卡逐手回投、两级留用保护及跨星 5+4+3 / 5+4+4 与同星升星分支的极值。 */
import { expect, it } from 'vitest';
import { CARD_TYPE } from '../src/features/realm-card-synthesis/model/synthesis-card-types';
import type {
  StarCounts,
  SynthesisInventory,
} from '../src/features/realm-card-synthesis/model/synthesis-inventory';
import { buildSynthesisPlan } from '../src/features/realm-card-synthesis/model/synthesis-plan';
import { DEFAULT_SYNTHESIS_PREFERENCES } from '../src/features/realm-card-synthesis/model/synthesis-preferences';
import {
  estimateSynthesis,
  simulateSynthesis,
} from '../src/features/realm-card-synthesis/model/synthesis-simulation';

/** 构造匿名库存。@param variant 非太阴材料。@param taiyin 太阴材料。@returns 已按留用规则分组的库存。 */
function inventory(
  variant: Partial<StarCounts>,
  taiyin: Partial<StarCounts> = {},
): SynthesisInventory {
  const empty = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 };
  return {
    variant: { ...empty, ...variant },
    taiyin: { ...empty, ...taiyin },
    keptTaiko: empty,
    keptFish: empty,
    total: 0,
    unclassified: 0,
  };
}

it('首手达标就留用，伞室内回到库存并继续按最高星级洗卡', () => {
  const stock = inventory({ 1: 6, 5: 1, 6: 1 });
  const plan = buildSynthesisPlan(stock);
  const simulation = simulateSynthesis({ stock, plan, tryUpgrade: false });
  expect(simulation.limited).toBe(false);
  expect(simulation.overall).toMatchObject({
    times: [2, 3],
    taiko: [0, 2],
    fish: [0, 2],
    kept: [0, 2],
  });
  const keep = simulation.branches.find(({ outcome }) => outcome.type === CARD_TYPE.taiko);
  const reroll = simulation.branches.find(({ outcome }) => outcome.type === CARD_TYPE.umbrella);
  expect(keep).toMatchObject({
    next: { pool: 'variant', stars: [5, 1, 1] },
    bounds: { taiko6: [1, 1] },
  });
  expect(reroll).toMatchObject({ next: { pool: 'variant', stars: [6, 1, 1] } });
  expect(stock.variant).toMatchObject({ 1: 6, 5: 1, 6: 1 });
});

it('跨星 5+4+3 与同星 5+5+5 升出 6 星后均可无越界转回 6+1+1 洗卡', () => {
  const sixPrefs = { target: 'taiko', strategy: 'six-star', keepOther: true } as const;
  /** 跨星 5+4+3 加 2 张 1 星：首手走 5+4+3，升出 6 星伞室内后无缝转 6+1+1。 */
  const crossStock = inventory({ 1: 2, 3: 1, 4: 1, 5: 1 });
  const crossPlan = buildSynthesisPlan(crossStock, sixPrefs);
  expect(crossPlan.steps[0].stars).toEqual([5, 4, 3]);
  const crossSim = simulateSynthesis({ stock: crossStock, plan: crossPlan, tryUpgrade: false });
  expect(crossSim.limited).toBe(false);
  expect(
    crossSim.branches.find(
      ({ outcome }) => outcome.type === CARD_TYPE.umbrella && outcome.star === 6,
    ),
  ).toMatchObject({
    next: { pool: 'variant', stars: [6, 1, 1] },
    bounds: { times: [2, 2], taiko6: [0, 1] },
  });
  expect(
    crossSim.branches.find(({ outcome }) => outcome.type === CARD_TYPE.taiko && outcome.star === 6),
  ).toMatchObject({
    next: null,
    bounds: { times: [1, 1], taiko6: [1, 1] },
  });

  /** 纯 5+5+5 同星冲 6 保持与原先一致，保守估算多 6 星不计 4 星太鼓上限。 */
  const tripleStock = inventory({ 1: 2, 5: 3 });
  const triplePlan = buildSynthesisPlan(tripleStock, sixPrefs);
  expect(
    estimateSynthesis({ stock: tripleStock, plan: triplePlan, tryUpgrade: false }),
  ).toMatchObject({
    limited: true,
    overall: { taiko4: [0, 0] },
  });
});

it('关闭兼留另一种成品时按偏好回投，太阴跨池与积极升星分支按预期衔接', () => {
  const recyclePrefs = { ...DEFAULT_SYNTHESIS_PREFERENCES, keepOther: false };
  const stock = inventory({ 1: 4, 6: 1 });
  const plan = buildSynthesisPlan(stock, recyclePrefs);
  const request = { stock, plan, tryUpgrade: false };
  const simulation = simulateSynthesis(request);
  const fishFirst = simulation.branches.find(({ outcome }) => outcome.type === CARD_TYPE.fish);
  expect(fishFirst).toMatchObject({
    next: { pool: 'variant', stars: [6, 1, 1] },
    bounds: { times: [2, 2], fish: [0, 0] },
  });
  expect(estimateSynthesis(request)).toMatchObject({
    limited: true,
    overall: { times: [1, 2], fish: [0, 0] },
  });

  /** 太阴首手变异出伞室内后，进入非太阴池继续洗；剩余 4+4+4 与 1+1+1 积极衔接。 */
  const crossStock = inventory({ 1: 4 }, { 1: 2, 4: 3, 6: 1 });
  const crossPlan = buildSynthesisPlan(crossStock);
  const extra = simulateSynthesis({ stock: crossStock, plan: crossPlan, tryUpgrade: true });
  expect(extra.overall).toMatchObject({ times: [3, 4], kept: [0, 2], taiko6: [0, 2] });
  expect(extra.branches.find(({ outcome }) => outcome.type === CARD_TYPE.umbrella)).toMatchObject({
    next: { pool: 'variant', stars: [6, 1, 1] },
  });
});
