/** @file 为大库存分散寻找初始方案，不删除正式候选，后续仍进行无损剪枝搜索。 */
import { evaluateCombination, constraintViolation, validCombination } from './search-combination';
import type { OrderedSoul } from './search-order';
import { refineSearchSeeds } from './search-refine';
import type { Metric, SearchOptions, SearchResult } from './search-types';
import { setBonus } from './set-bonus';

/** 获取暴伤乘积类目标对应的主属性字段。@param metric 计算目标。@returns 攻击/生命/防御键或空。 */
function seedProductKey(metric: Metric): 'attack' | 'hp' | 'defense' | null {
  if (metric === 'damage' || metric === 'damageExpectation') return 'attack';
  if (metric === 'hpDamage' || metric === 'healing' || metric === 'shield') return 'hp';
  if (metric === 'defenseDamage') return 'defense';
  return null;
}

/**
 * 从不同属性权衡出发找初始方案，不修改正式候选顺序。
 * @param slots 六个位置的全部合法候选。
 * @param options 裸面板、配方与硬限制。
 * @param add 接收通过完整条件验证的真实方案。
 * @returns 初始阶段实际完整核算的组合数量。
 */
export function seedSearch(
  slots: OrderedSoul[][],
  options: SearchOptions,
  add: (result: SearchResult) => void,
): number {
  if (
    slots.reduce((count, slot) => count * slot.length, 1) < 1000000 ||
    (options.resultLimit ?? 1) < 15 ||
    options.limit < 10000
  )
    return 0;
  const key = seedProductKey(options.metric);
  if (!key) return 0;
  /** ratio 只影响初始权衡，所有方案实际评分仍按完整面板计算。 */
  const ratio = options.base[key] / options.base.critDamage;
  if (!Number.isFinite(ratio) || ratio <= 0) return 0;
  const pools = slots.map(() => new Set<OrderedSoul>());
  const starts: OrderedSoul[][] = [];
  for (const includeSet of [false, true])
    for (const factor of [0.5, 1, 2])
      for (const weight of [0, 0.5, 1, 2, 4]) {
        const chosen = slots.map((slot, position) => {
          const ordered = slot.map((item) => {
            /** 两件套摊分只用于起点排序，最终始终按同套装实际件数重新核算。 */
            const effect = includeSet ? setBonus(String(item.soul.suitId)) : null;
            const setGain =
              effect?.key === `${key}Rate` ? (options.base[key] * effect.value) / 2 : 0;
            const critGain = effect?.key === 'crit' ? effect.value / 2 : 0;
            return {
              item,
              score:
                item.bonus[key] +
                options.base[key] * item.bonus[`${key}Rate`] +
                setGain +
                ratio * factor * (item.bonus.critDamage + weight * (item.bonus.crit + critGain)),
            };
          });
          ordered.sort((a, b) => b.score - a.score);
          for (const entry of ordered.slice(0, 3)) pools[position].add(entry.item);
          return ordered[0].item;
        });
        if (!starts.some((entry) => entry.every((item, index) => item === chosen[index])))
          starts.push(chosen);
      }
  /** 初始阶段预算独立受限，给正式搜索留足空间；精度偏好不参与任何筛选。 */
  const budget = Math.min(100000, Math.floor(options.limit / 8));
  let checked = 0;
  const seeds: OrderedSoul[][] = [];
  seeding: for (const chosen of starts) {
    let current = evaluateCombination(chosen, options);
    let distance = constraintViolation(current, options);
    checked++;
    for (let round = 0; round < 6; round++) {
      let changed = false;
      for (let position = 0; position < 6; position++)
        for (const item of slots[position]) {
          if (checked >= budget) break seeding;
          const previous = chosen[position];
          chosen[position] = item;
          const candidate = evaluateCombination(chosen, options);
          const nextDistance = constraintViolation(candidate, options);
          checked++;
          if (validCombination(candidate, options)) add(candidate);
          if (
            nextDistance < distance ||
            (nextDistance === distance && candidate.value > current.value)
          ) {
            current = candidate;
            distance = nextDistance;
            changed = true;
          } else chosen[position] = previous;
        }
      if (!changed) break;
    }
    if (validCombination(current, options)) {
      add(current);
      if (!seeds.some((entry) => entry.every((item, index) => item === chosen[index])))
        seeds.push([...chosen]);
    }
  }
  seeds.sort(
    (a, b) => evaluateCombination(b, options).value - evaluateCombination(a, options).value,
  );
  checked += refineSearchSeeds(
    seeds.slice(0, 6),
    pools.map((pool) => [...pool]),
    options,
    add,
    budget,
  );
  return checked;
}
