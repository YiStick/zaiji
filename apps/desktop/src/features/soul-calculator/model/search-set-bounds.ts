/** @file 按剩余号位和已选套装约束额外两件套上界，不把三套加成永久留到最后一件。 */
import type { PanelBonus } from './panel';
import { emptyBonus } from './panel';
import type { BonusRange } from './search-bounds';
import type { OrderedSoul } from './search-order';
import { setBonus } from './set-bonus';

/** 属性键到定长索引下标的映射，供零 Map 分配统计单件套装。 */
const BONUS_KEYS = Object.keys(emptyBonus) as (keyof PanelBonus)[];
const BONUS_KEY_INDEX = new Map<keyof PanelBonus, number>(
  BONUS_KEYS.map((key, index) => [key, index]),
);

/** 套装范围查询句柄，同时提供兼容数组前缀和零分配增量计数两种查询入口。 */
export interface RemainingSetRangeLookup {
  (index: number, chosen: OrderedSoul[]): BonusRange;
  /** 使用 DFS 增量维护的套装计数 Map 与复用缓冲零分配查询。 */
  readonly fromCounts: (index: number, counts: ReadonlyMap<string, number>) => BonusRange;
}

/** 构造散件及非固定配方的保守套装范围查询。 */
export function remainingSetRanges(
  ranges: BonusRange[],
  slots: OrderedSoul[][],
): RemainingSetRangeLookup {
  /** effects 缓存本库存已核对的普通套装，available 记录各后缀还可能出现的套装。 */
  const effects = new Map<string, { key: keyof PanelBonus; keyIndex: number; value: number }>();
  const available = slots.map((_, index) => {
    const ids = new Set<string>();
    for (let slotIndex = index; slotIndex < slots.length; slotIndex++) {
      for (const item of slots[slotIndex]) {
        const id = String(item.soul.suitId);
        const effect = setBonus(id);
        if (effect) {
          effects.set(id, { ...effect, keyIndex: BONUS_KEY_INDEX.get(effect.key)! });
          ids.add(id);
        }
      }
    }
    return ids;
  });
  /** possible 扁平化为数组元组，避免热循环中反复遍历 Map 迭代器。 */
  const possible = available.map((ids) => {
    const values = new Map<keyof PanelBonus, number>();
    for (const id of ids) {
      const effect = effects.get(id)!;
      values.set(effect.key, Math.max(values.get(effect.key) ?? 0, effect.value));
    }
    return [...values.entries()].map(
      ([key, value]) => [key, BONUS_KEY_INDEX.get(key)!, value] as const,
    );
  });

  const singlesBuffer = new Int32Array(BONUS_KEYS.length);
  const scratchHigh: PanelBonus = { ...emptyBonus };
  const scratchRange: BonusRange = { low: emptyBonus, high: scratchHigh };

  /** 将给定套装计数写入目标 BonusRange 的 high 对象。 */
  function applyCounts(
    index: number,
    counts: ReadonlyMap<string, number>,
    targetHigh: PanelBonus,
  ): void {
    const range = ranges[index];
    const remaining = slots.length - index;
    singlesBuffer.fill(0);
    const availIds = available[index];
    for (const [id, count] of counts) {
      if (count !== 1 && count !== 5) continue;
      const effect = effects.get(id);
      if (effect && availIds.has(id)) singlesBuffer[effect.keyIndex] += 1;
    }
    targetHigh.attack = range.high.attack;
    targetHigh.hp = range.high.hp;
    targetHigh.defense = range.high.defense;
    targetHigh.speed = range.high.speed;
    targetHigh.crit = range.high.crit;
    targetHigh.critDamage = range.high.critDamage;
    targetHigh.effectHit = range.high.effectHit;
    targetHigh.effectResist = range.high.effectResist;
    targetHigh.attackRate = range.high.attackRate;
    targetHigh.hpRate = range.high.hpRate;
    targetHigh.defenseRate = range.high.defenseRate;
    const entries = possible[index];
    for (let i = 0; i < entries.length; i++) {
      const [key, keyIndex, value] = entries[i];
      const activations = Math.min(remaining, (remaining + singlesBuffer[keyIndex]) >> 1);
      targetHigh[key] += value * activations;
    }
  }

  /** 兼容调用：返回独立 BonusRange，供单测保留跨调用结果。 */
  const lookup = ((index: number, chosen: OrderedSoul[]): BonusRange => {
    const range = ranges[index];
    if (index === slots.length) return range;
    const counts = new Map<string, number>();
    for (const item of chosen) {
      const id = String(item.soul.suitId);
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    const high = { ...range.high };
    applyCounts(index, counts, high);
    return { low: range.low, high };
  }) as RemainingSetRangeLookup & {
    fromCounts: (index: number, counts: ReadonlyMap<string, number>) => BonusRange;
  };

  lookup.fromCounts = (index: number, counts: ReadonlyMap<string, number>): BonusRange => {
    const range = ranges[index];
    if (index === slots.length) return range;
    applyCounts(index, counts, scratchHigh);
    scratchRange.low = range.low;
    return scratchRange;
  };

  return lookup;
}
