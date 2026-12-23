/** @file 为固定四加二等配方按剩余套装件数计算保守属性范围。 */
import type { PanelBonus, PanelStats } from './panel';
import { emptyBonus } from './panel';
import type { BonusRange } from './search-bounds';
import { suffixRanges } from './search-bounds';
import type { OrderedSoul } from './search-order';

/** 面板加成字段，以相同顺序合并各位置的范围。 */
const keys = Object.keys(emptyBonus) as (keyof PanelBonus)[];

/**
 * 构造固定两套装配方的动态规划查询；各属性独立取极值，保持保守。
 * @param slots 已按搜索顺序排列的六个位置。
 * @param base 式神基础面板。
 * @param ids 两个套装编号。
 * @returns 按位置和两套装剩余件数查询范围的函数；不可配齐时返回空。
 */
export function setRanges(
  slots: OrderedSoul[][],
  base: PanelStats,
  ids: [string, string],
): (index: number, first: number, second: number) => BonusRange | null {
  /** 单个位置分别取两种套装的属性极值。 */
  const perSlot = slots.map((slot) =>
    ids.map((id) => {
      const matching = slot
        .filter((item) => String(item.soul.suitId) === id)
        .map((item) => item.bonus);
      return matching.length ? suffixRanges([matching], base)[0] : null;
    }),
  );
  /** 缓存每个位置和剩余数量对应的范围。 */
  const memo = new Map<string, BonusRange | null>();
  /**
   * 查询从当前位置起达到指定件数的属性范围。
   * @param index 当前搜索位置。
   * @param first 第一套装剩余件数。
   * @param second 第二套装剩余件数。
   * @returns 范围；无法凑齐时为空。
   */
  function lookup(index: number, first: number, second: number): BonusRange | null {
    if (first < 0 || second < 0 || first + second !== 6 - index) return null;
    if (index === 6) return { low: { ...emptyBonus }, high: { ...emptyBonus } };
    const cacheKey = `${index}:${first}:${second}`;
    if (memo.has(cacheKey)) return memo.get(cacheKey)!;
    let result: BonusRange | null = null;
    for (let suit = 0; suit < 2; suit++) {
      const current = perSlot[index][suit];
      const tail = lookup(index + 1, first - Number(suit === 0), second - Number(suit === 1));
      if (!current || !tail) continue;
      const low = { ...emptyBonus };
      const high = { ...emptyBonus };
      for (const key of keys) {
        low[key] = current.low[key] + tail.low[key];
        high[key] = current.high[key] + tail.high[key];
      }
      if (!result) result = { low, high };
      else
        for (const key of keys) {
          result.low[key] = Math.min(result.low[key], low[key]);
          result.high[key] = Math.max(result.high[key], high[key]);
        }
    }
    memo.set(cacheKey, result);
    return result;
  }
  return lookup;
}
