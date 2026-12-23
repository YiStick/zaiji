/** @file 为分支搜索预计算套装、按方向套装组及对怪增伤套装的后缀可用槽位表。 */
import type { OrderedSoul } from './search-order';
import type { SearchOptions } from './search-types';
import { allDamageBonusEntries, isDamageBonusMetric } from './set-damage-bonus';
import { suitDirectionOf } from './set-groups';

/** 预计算的后缀索引，避免搜索递归中反复扫描剩余槽位。 */
export interface SearchSuffixTables {
  /** 每个具体套装在 [index..5] 位置最多还能提供多少件。 */
  setSuffix: number[][];
  /** 每个方向在 [index..5] 位置中至少包含一件该方向御魂的槽位数。 */
  directionSuffix: ReadonlyMap<string, number>[];
  /** 启用套装增伤口径时，每个增伤套装在 [index..5] 位置最多可提供的件数。 */
  damageSuitSuffix: ReadonlyMap<string, number>[] | null;
}

/**
 * 针对已按搜索顺序排好的六个槽位构造后缀统计表。
 * @param slots 实际搜索顺序的六个候选池。
 * @param options 搜索参数。
 * @returns 具体套装、方向套装组与增伤套装的后缀计数表。
 */
export function buildSearchSuffixTables(
  slots: readonly OrderedSoul[][],
  options: SearchOptions,
): SearchSuffixTables {
  const setSuffix = options.sets.map((set) => {
    const counts = Array<number>(7).fill(0);
    for (let index = 5; index >= 0; index--) {
      counts[index] =
        counts[index + 1] +
        Number(slots[index].some((item) => String(item.soul.suitId) === set.id));
    }
    return counts;
  });

  const groupDirections = [...new Set((options.setGroups ?? []).map((rule) => rule.direction))];
  const directionSuffix: Map<string, number>[] = Array.from({ length: 7 }, () => new Map());
  for (let index = 5; index >= 0; index--) {
    const presentDirs = new Set<string>();
    for (const item of slots[index]) {
      const dir = suitDirectionOf(String(item.soul.suitId));
      if (dir) presentDirs.add(dir);
    }
    for (const dir of groupDirections) {
      const next = directionSuffix[index + 1].get(dir) ?? 0;
      directionSuffix[index].set(dir, next + Number(presentDirs.has(dir)));
    }
  }

  let damageSuitSuffix: Map<string, number>[] | null = null;
  if (options.damageBonusMode === 'with-set-bonus' && isDamageBonusMetric(options.metric)) {
    const bonusIds = allDamageBonusEntries(options.damageBonusOptions).map((rule) => rule.suitId);
    damageSuitSuffix = Array.from({ length: 7 }, () => new Map());
    for (let index = 5; index >= 0; index--) {
      const present = new Set(slots[index].map((item) => String(item.soul.suitId)));
      for (const id of bonusIds) {
        const next = damageSuitSuffix[index + 1].get(id) ?? 0;
        damageSuitSuffix[index].set(id, next + Number(present.has(id)));
      }
    }
  }

  return { setSuffix, directionSuffix, damageSuitSuffix };
}
