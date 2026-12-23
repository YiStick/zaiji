/** @file 穷举每个前缀的剩余套装触发数，确认深层剪枝上界收紧且不低估合法加成。 */
import { expect, it } from 'vitest';
import { emptyBonus } from '../src/features/soul-calculator/model/panel';
import { remainingSetRanges } from '../src/features/soul-calculator/model/search-set-bounds';
import type { OrderedSoul } from '../src/features/soul-calculator/model/search-order';

/** 两种套装各两个位置选择；零单件收益使测试只检查套装。 */
const slots: OrderedSoul[][] = Array.from({ length: 6 }, (_, position) =>
  [300030, 300048].map((suitId) => ({
    soul: { uid: `${position}-${suitId}`, suitId, equipId: (position + 11) * 10000 + 6 },
    bonus: { ...emptyBonus },
  })),
);
const ranges = Array.from({ length: 7 }, () => ({
  low: { ...emptyBonus },
  high: { ...emptyBonus },
}));

/** 对同一套装计数直接核算生效次数。@param count 同套装件数。@returns 已生效的两件套次数。 */
function activations(count: number): number {
  return Number(count >= 2) + Number(count >= 6);
}

it('所有六十四种组合的每个前缀都没有低估未来套装收益', () => {
  const lookup = remainingSetRanges(ranges, slots);
  for (let value = 0; value < 64; value++) {
    const chosen = slots.map((slot, index) => slot[(value >> index) & 1]);
    for (let index = 0; index <= 6; index++) {
      const prefix = chosen.slice(0, index);
      const bound = lookup(index, prefix);
      for (const id of [300030, 300048]) {
        const before = activations(prefix.filter((item) => item.soul.suitId === id).length);
        const after = activations(chosen.filter((item) => item.soul.suitId === id).length);
        expect(bound.high[id === 300030 ? 'crit' : 'attackRate'] + 1e-12).toBeGreaterThanOrEqual(
          (after - before) * 0.15,
        );
      }
    }
  }
});

it('没有待补齐套装时最后一件不再凭空增加三套加成，五件同套装仍可触发第二次', () => {
  const lookup = remainingSetRanges(ranges, slots);
  expect(
    lookup(
      5,
      slots.slice(0, 5).map((slot) => slot[0]),
    ).high.crit,
  ).toBeCloseTo(0.15);
  const mixed = slots.slice(0, 5).map((slot, index) => slot[index < 3 ? 0 : 1]);
  expect(lookup(5, mixed).high.crit).toBe(0);
  expect(lookup(5, mixed).high.attackRate).toBe(0);
  expect(
    lookup(
      6,
      slots.map((slot) => slot[0]),
    ).high.crit,
  ).toBe(0);
});
