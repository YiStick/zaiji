/** @file 按位置准备候选，应用全部游戏过滤开关，单套搜索可合并等属性，多套搜索保留不同实例。 */
import type { SoulRecord } from '../../../shared/types/account-types';
import type { PanelBonus } from './panel';
import { keys, soulBonus } from './search-attributes';
import type { OrderedSoul } from './search-order';
import type { SearchOptions } from './search-types';
import { matchSoulFilterPosition, normalizeUidSet } from './soul-filters';

/**
 * 建立位置候选并隔离缺失属性与被过滤御魂。
 * @param souls 原始库存，不修改任何实例。
 * @param options 配方、主属性、星级、强化、装备状态及排除实例限制。
 * @param preserveInstances 是否保留同属性不同实例以组成不同配装。
 * @returns 六个候选池、缺失数量及固定配方标记。
 */
export function prepareSearchCandidates(
  souls: SoulRecord[],
  options: SearchOptions,
  preserveInstances: boolean,
) {
  /** slots 与 seen 分别存储位置候选和该位置已处理的实例或属性签名。 */
  const slots: OrderedSoul[][] = Array.from({ length: 6 }, () => []);
  const seen = Array.from({ length: 6 }, () => new Set<string>());
  const requested = new Set(options.sets.map((set) => set.id));
  const hasSetGroups = (options.setGroups?.length ?? 0) > 0;
  const onlyRequested =
    !hasSetGroups &&
    requested.size === options.sets.length &&
    options.sets.every((set) => set.count >= 0) &&
    options.sets.reduce((sum, set) => sum + set.count, 0) === 6;
  const excludedSet = normalizeUidSet(options.excludedUids);
  const allowedSet = normalizeUidSet(options.allowedUids);
  let incomplete = 0;
  for (const [index, soul] of souls.entries()) {
    const position = matchSoulFilterPosition(soul, options, excludedSet, allowedSet);
    if (!position) continue;
    if (onlyRequested && !requested.has(String(soul.suitId))) continue;
    const bonus = soulBonus(soul);
    if (!bonus) {
      incomplete++;
      continue;
    }
    /** 多套方案保留不同 uid；缺少 uid 时按库存条目区分，不凭属性认定同一实例。 */
    let signature: string;
    if (preserveInstances) {
      signature = soul.uid == null ? `entry:${index}` : `uid:${String(soul.uid)}`;
    } else {
      signature = JSON.stringify([
        String(soul.suitId),
        ...Object.keys(keys).map((key) => bonus[key as keyof PanelBonus]),
      ]);
    }
    if (seen[position - 1].has(signature)) continue;
    seen[position - 1].add(signature);
    slots[position - 1].push({ soul, bonus });
  }
  return { slots, incomplete, onlyRequested };
}
