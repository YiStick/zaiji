/** @file 通过两个号位协同替换改善初始方案，允许用一个位置补暴击、另一个位置换取更高伤害。 */
import { evaluateCombination, validCombination } from './search-combination';
import type { OrderedSoul } from './search-order';
import type { SearchOptions, SearchResult } from './search-types';

/**
 * 对有限初始方案做成对改进，仅在初始阶段使用候选子集，正式搜索仍保留全库存。
 * @param seeds 已通过硬条件的初始六件组合。
 * @param pools 不同属性权衡生成的候选集合。
 * @param options 原始面板、套装和硬限制。
 * @param add 接收经过完整验证的方案。
 * @param budget 本阶段完整计算次数上限。
 * @returns 实际完整核算次数。
 */
export function refineSearchSeeds(
  seeds: OrderedSoul[][],
  pools: OrderedSoul[][],
  options: SearchOptions,
  add: (result: SearchResult) => void,
  budget: number,
): number {
  let checked = 0;
  for (const seed of seeds) {
    const chosen = [...seed];
    let current = evaluateCombination(chosen, options);
    for (let round = 0; round < 3; round++) {
      let changed = false;
      for (let first = 0; first < 5; first++)
        for (let second = first + 1; second < 6; second++) {
          let bestFirst = chosen[first];
          let bestSecond = chosen[second];
          for (const a of new Set([bestFirst, ...pools[first]]))
            for (const b of new Set([bestSecond, ...pools[second]])) {
              if (checked >= budget) return checked;
              chosen[first] = a;
              chosen[second] = b;
              const candidate = evaluateCombination(chosen, options);
              checked++;
              if (validCombination(candidate, options)) {
                add(candidate);
                if (candidate.value > current.value) {
                  current = candidate;
                  bestFirst = a;
                  bestSecond = b;
                  changed = true;
                }
              }
            }
          chosen[first] = bestFirst;
          chosen[second] = bestSecond;
        }
      if (!changed) break;
    }
  }
  return checked;
}
