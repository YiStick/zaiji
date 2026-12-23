/** @file 验证两级目标、保三星配对、全四档积极升星（冲 6 / 冲 5 / 升 4 / 升 3）与真实库存排单。 */
import { expect, it } from 'vitest';
import { buildSynthesisInventory } from '../src/features/realm-card-synthesis/model/synthesis-inventory';
import type { StarCounts } from '../src/features/realm-card-synthesis/model/synthesis-inventory';
import { buildSynthesisPlan } from '../src/features/realm-card-synthesis/model/synthesis-plan';
import {
  DEFAULT_SYNTHESIS_PREFERENCES,
  keptStarFloor,
} from '../src/features/realm-card-synthesis/model/synthesis-preferences';

/** 组装虚拟星级库存。@param stars 从一至六星的张数，缺项默认零。@returns 按星级索引的份数。 */
function counts(...stars: number[]): StarCounts {
  return {
    1: stars[0] ?? 0,
    2: stars[1] ?? 0,
    3: stars[2] ?? 0,
    4: stars[3] ?? 0,
    5: stars[4] ?? 0,
    6: stars[5] ?? 0,
  };
}

/** 组装匿名材料库存。@param variant 非太阴材料。@param taiyin 太阴材料。@returns 满足排单输入的库存。 */
function makeInventory(variant: StarCounts, taiyin: StarCounts = counts()) {
  return {
    taiyin,
    variant,
    keptTaiko: counts(),
    keptFish: counts(),
    unclassified: 0,
    total: 0,
  };
}

it('按两级目标校验留用星级门槛，多数量保四星太鼓与五星斗鱼，多 6 星释放四星冲 6', () => {
  const cards = [
    { uid: 'one', itemId: 200002 },
    { uid: 'taiko4', itemId: 200034 },
    { uid: 'taiko5', itemId: 200035 },
    { uid: 'fish4', itemId: 200024 },
    { uid: 'fish5', itemId: 200025 },
    { uid: 'fish5', itemId: 200025 },
    { uid: 'bad', itemId: 999999 },
    null,
  ];
  const qtyStock = buildSynthesisInventory(cards, DEFAULT_SYNTHESIS_PREFERENCES);
  expect(qtyStock).toMatchObject({
    taiyin: counts(0, 1),
    variant: counts(0, 0, 0, 1),
    keptTaiko: counts(0, 0, 0, 1, 1),
    keptFish: counts(0, 0, 0, 0, 1),
    unclassified: 2,
    total: 7,
  });
  const sixStock = buildSynthesisInventory(cards, {
    target: 'taiko',
    strategy: 'six-star',
    keepOther: true,
  });
  expect(sixStock).toMatchObject({
    variant: counts(0, 0, 0, 2),
    keptTaiko: counts(0, 0, 0, 0, 1),
    keptFish: counts(0, 0, 0, 0, 1),
  });
  expect(
    keptStarFloor('taiko', { target: 'fish', strategy: 'quantity', keepOther: false }),
  ).toBeNull();
  expect(
    keptStarFloor('fish', { target: 'taiko', strategy: 'six-star', keepOther: false }),
  ).toBeNull();
  expect(buildSynthesisInventory(undefined)).toBeNull();
  expect(buildSynthesisInventory([])?.total).toBe(0);
});

it('低星配对按保三星顺序先耗尽一二星，洗完后把保全的三星胚胎积极投入升 4 星', () => {
  /** 洗 1 手 6 星先用 1+2 保住 3 张 3 星，随后积极用剩余 3+3+2 升 4 星。 */
  const oneBase = buildSynthesisPlan(makeInventory(counts(1, 2, 3, 0, 0, 1)));
  expect(oneBase.steps.map((step) => [step.stars.join(''), step.times])).toEqual([
    ['612', 1],
    ['332', 1],
  ]);

  /** 洗 2 手 6 星先按 1+1、2+2 保住 3 张 3 星，随后用 3+3+3 向上造 4–5 星。 */
  const twoBases = buildSynthesisPlan(makeInventory(counts(2, 2, 3, 0, 0, 2)));
  expect(twoBases.steps.map((step) => [step.stars.join(''), step.times])).toEqual([
    ['611', 1],
    ['622', 1],
    ['333', 1],
  ]);
});

it('多数量模式先洗高星再按冲 6 破局；无低星 4/5 星大库存优先 5+4+4 与 4+4+4 零烂仓库', () => {
  const stock = makeInventory(counts(6, 0, 0, 3, 1, 1), counts(10, 0, 0, 4, 1, 1));
  const taikoQty = buildSynthesisPlan(stock, DEFAULT_SYNTHESIS_PREFERENCES);
  expect(taikoQty.steps.map((step) => [step.pool, step.stars.join(''), step.times])).toEqual([
    ['variant', '611', 1],
    ['variant', '511', 1],
    ['variant', '411', 1],
    ['taiyin', '611', 1],
    ['taiyin', '511', 1],
    ['taiyin', '411', 3],
  ]);
  const fishOnly = buildSynthesisPlan(stock, {
    target: 'fish',
    strategy: 'quantity',
    keepOther: false,
  });
  expect(
    fishOnly.steps.map((step) => [step.pool, step.stars.join(''), step.times, step.maxTimes]),
  ).toEqual([
    ['variant', '611', 1, 1],
    ['variant', '511', 1, 1],
    ['taiyin', '611', 1, 1],
    ['taiyin', '511', 1, 1],
    ['variant', '444', 1, 1],
    ['taiyin', '444', 1, 1],
    ['taiyin', '111', 1, 2],
  ]);

  /** 用户真实库存画像：44×5★ + 72×4★ 非太阴与 391×4★ 太阴，缺低星时立即给出 5+4+4 与 4+4+4。 */
  const realStock = makeInventory(counts(0, 0, 0, 72, 44, 0), counts(0, 0, 0, 391, 0, 0));
  const realPlan = buildSynthesisPlan(realStock, DEFAULT_SYNTHESIS_PREFERENCES);
  expect(
    realPlan.steps.map((step) => [step.pool, step.stars.join(''), step.times, step.maxTimes]),
  ).toEqual([
    ['variant', '544', 1, 36],
    ['variant', '444', 1, 23],
    ['taiyin', '444', 1, 130],
  ]);
});

it('多 6 星模式按最省高星顺序覆盖 5+4+3 / 5+4+4 / 冲 5 / 零散五星 / 升 4 / 升 3 全梯队', () => {
  const sixPrefs = { target: 'taiko', strategy: 'six-star', keepOther: true } as const;
  /** 含 3/4/5 星时优先 5+4+3 省五星又省四星，再排 4+4+4 与冲 5 的 4+3+3。 */
  const ladder = buildSynthesisPlan(makeInventory(counts(0, 0, 5, 5, 5, 0)), sixPrefs);
  expect(
    ladder.steps.map((step) => [step.pool, step.stars.join(''), step.times, step.maxTimes]),
  ).toEqual([
    ['variant', '543', 1, 5],
    ['variant', '444', 1, 1],
    ['variant', '433', 1, 1],
  ]);

  /** 仅 2×5★ + 3×4★ + 4×1★：先 5+4+4 冲 6，剩余 1 张 5★ 凑不成冲 6 后自动洗 5+1+1。 */
  const spareFive = buildSynthesisPlan(makeInventory(counts(4, 0, 0, 3, 2, 0)), sixPrefs);
  expect(spareFive.steps.map((step) => [step.stars.join(''), step.times])).toEqual([
    ['544', 1],
    ['511', 1],
  ]);
  expect(spareFive.remaining.variant[1]).toBe(2);

  /** 两池低星独立升 4 星与升 3 星：非太阴不再被封禁 3+2+1 / 2+1+1 / 1+1+1，太阴也不受跨池锁死。 */
  const lowBoth = buildSynthesisPlan(
    makeInventory(counts(5, 3, 2, 0, 0, 0), counts(6, 1, 0, 0, 0, 0)),
    sixPrefs,
  );
  expect(
    lowBoth.steps.map((step) => [step.pool, step.stars.join(''), step.times, step.maxTimes]),
  ).toEqual([
    ['variant', '321', 1, 2],
    ['variant', '211', 1, 2],
    ['taiyin', '211', 1, 1],
  ]);

  /** 冲 5 阶梯 4+3+2 与纯 1 星 / 纯 2 星兜底升星均可独立触发。 */
  const tierFive = buildSynthesisPlan(makeInventory(counts(0, 2, 2, 2, 0, 0)), sixPrefs);
  expect(tierFive.steps[0]).toMatchObject({ stars: [4, 3, 2], times: 1, maxTimes: 2 });
  const pureTiny = buildSynthesisPlan(
    makeInventory(counts(6, 0, 0), counts(0, 6, 0)),
    DEFAULT_SYNTHESIS_PREFERENCES,
  );
  expect(pureTiny.steps.map((step) => [step.pool, step.stars.join(''), step.times])).toEqual([
    ['taiyin', '222', 1],
    ['variant', '111', 1],
  ]);
});
