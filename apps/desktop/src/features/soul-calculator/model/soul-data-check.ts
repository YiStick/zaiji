/** @file 识别当前配方与筛选范围内因旧快照缺少首领固有属性的候选。 */
import type { SoulRecord } from '../../../shared/types/account-types';
import type { SearchOptions } from './search-types';
import { singleBonus } from './single-bonus';
import { matchSoulFilterPosition, normalizeUidSet } from './soul-filters';

/**
 * 统计筛选范围内缺少或无法识别固有属性的御魂。
 * @param souls 当前账号的御魂快照。
 * @param options 本次搜索的套装、位置、强化、星级与装备过滤条件。
 * @returns 需要重新读取的候选数量。
 */
export function countMissingSoulData(souls: SoulRecord[], options: SearchOptions): number {
  const ids = new Set(options.sets.map((set) => set.id));
  const hasGroups = (options.setGroups?.length ?? 0) > 0;
  const restricted =
    !hasGroups &&
    ids.size === options.sets.length &&
    options.sets.every((set) => set.count >= 0) &&
    options.sets.reduce((sum, set) => sum + set.count, 0) === 6;
  const excludedSet = normalizeUidSet(options.excludedUids);
  const allowedSet = normalizeUidSet(options.allowedUids);
  return souls.filter((soul) => {
    const position = matchSoulFilterPosition(soul, options, excludedSet, allowedSet);
    if (!position) return false;
    if (restricted && !ids.has(String(soul.suitId))) return false;
    return singleBonus(soul) === null;
  }).length;
}
