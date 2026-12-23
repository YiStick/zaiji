/** @file 从已读取御魂中搜索六号位组合，严格按游戏口径计算面板、套装组与可选增伤。 */
import type { SoulRecord } from '../../../shared/types/account-types';
import { soulPosition } from '../../souls/souls';
import type { PanelBonus } from './panel';
import { calculatePanel, emptyBonus } from './panel';
import { objectiveMetricScore } from './search-attributes';
import { cannotImprove, suffixRanges } from './search-bounds';
import { addBonusInto, isNeededSet } from './search-bounds-math';
import { orderSouls } from './search-order';
import type { SearchOptions, SearchOutcome } from './search-types';
import { prepareSearchCandidates } from './search-candidates';
import { createSearchRanking, searchResultLimit } from './search-ranking';
import { setBonus } from './set-bonus';
import { allDamageBonusEntries, maxReachableDamageMultiplierFromCounts } from './set-damage-bonus';
import {
  canStillSatisfyPreparedSetGroups,
  matchesSetRules,
  prepareSetGroupRules,
  summarizeActiveSets,
} from './set-groups';
import { remainingSetRanges } from './search-set-bounds';
import { buildSearchSuffixTables } from './search-set-suffix';
import { productUpperBounds } from './search-product-bounds';
import { matchesConstraints } from './search-leaf';
import { seedSearch } from './search-seeds';
import { setRanges } from './set-search-bounds';
export { emptyBonus } from './panel';
export { metricValue, soulBonus } from './search-attributes';
export type { Constraint, Metric, SearchOptions, SearchResult } from './search-types';

/** 搜索六个位置的组合。达到上限会明确返回截断标记，不能视为全局最优。 */
export function searchSouls(
  souls: SoulRecord[],
  options: SearchOptions,
  progress?: (visited: number, checked: number) => void,
): SearchOutcome {
  const resultLimit = searchResultLimit(options.resultLimit);
  const ranking = createSearchRanking(resultLimit);
  const { slots, incomplete, onlyRequested } = prepareSearchCandidates(
    souls,
    options,
    resultLimit > 1,
  );
  if (slots.some((slot) => slot.length === 0)) {
    return { result: null, results: [], checked: 0, truncated: false, incomplete };
  }
  orderSouls(slots, options);
  slots.sort((left, right) => left.length - right.length);
  const rawSuffix = suffixRanges(
    slots.map((slot) => slot.map((item) => item.bonus)),
    options.base,
  );
  const productCannotImprove = productUpperBounds(slots, options, rawSuffix);
  const fixedPair =
    onlyRequested &&
    options.sets.length === 2 &&
    options.sets.every((set) => set.count === 2 || set.count === 4);
  const bySet = fixedPair
    ? setRanges(slots, options.base, [options.sets[0].id, options.sets[1].id])
    : null;
  const totals: PanelBonus[] = Array.from({ length: 7 }, () => ({ ...emptyBonus }));
  Object.assign(totals[0], options.extra);
  if (fixedPair) {
    for (const set of options.sets) {
      const bonus = setBonus(set.id);
      if (bonus) totals[0][bonus.key] += bonus.value;
    }
  }
  const suffix = remainingSetRanges(rawSuffix, slots);
  const { setSuffix, directionSuffix, damageSuitSuffix } = buildSearchSuffixTables(slots, options);
  const distinctSets = new Set(options.sets.map((set) => set.id)).size === options.sets.length;
  const setGroups = options.setGroups ?? [];
  const preparedSetGroups =
    setGroups.length > 0 ? prepareSetGroupRules(options.sets, setGroups) : null;
  const damageEntries = damageSuitSuffix ? allDamageBonusEntries(options.damageBonusOptions) : null;
  /** 预规范化每件候选的 suitId 与两件套加成，避免在百万级循环中重复 String() 与查表。 */
  const slotPositions = slots.map((slot) => soulPosition(slot[0].soul.equipId)! - 1);
  const preparedSlots = slots.map((slot) =>
    slot.map((item) => {
      const suitId = String(item.soul.suitId);
      return { soul: item.soul, bonus: item.bonus, suitId, effect: setBonus(suitId) };
    }),
  );
  const reqSets = options.sets;
  const deficitsByDepth = Array.from({ length: 7 }, () => new Int32Array(reqSets.length));

  let checked = seedSearch(slots, options, ranking.add);
  let visited = checked;
  if (checked) progress?.(visited, checked);
  const branchLimit = 1000000;
  let truncated = false;
  const chosen: SoulRecord[] = new Array(6);
  const suitCounts = new Map<string, number>();

  /** 逐位置递归枚举，套装与属性界限剪枝均保持保守无损且零节点堆分配。 */
  function visit(index: number): void {
    if (truncated) return;
    if (visited >= branchLimit) {
      truncated = true;
      return;
    }
    visited++;
    if (visited % 8192 === 0) progress?.(visited, checked);

    const deficits = deficitsByDepth[index];
    let required = 0;
    for (let s = 0; s < reqSets.length; s++) {
      const held = suitCounts.get(reqSets[s].id) ?? 0;
      if (held + setSuffix[s][index] < reqSets[s].count) return;
      const deficit = reqSets[s].count - held;
      deficits[s] = deficit > 0 ? deficit : 0;
      if (deficit > 0) required += deficit;
    }
    if (distinctSets && required > 6 - index) return;
    if (
      preparedSetGroups &&
      !canStillSatisfyPreparedSetGroups(
        suitCounts,
        6 - index,
        preparedSetGroups,
        directionSuffix[index],
      )
    )
      return;

    const total = totals[index];
    if (index === 6) {
      if (checked >= options.limit) {
        truncated = true;
        return;
      }
      checked++;
      const panel = calculatePanel(options.base, total);
      if (!matchesConstraints(panel, options.constraints)) return;
      const pieces: SoulRecord[] = new Array(6);
      for (let i = 0; i < 6; i++) pieces[slotPositions[i]] = chosen[i];
      if (setGroups.length > 0 && !matchesSetRules(pieces, reqSets, setGroups)) return;
      const scored = objectiveMetricScore(panel, pieces, options);
      ranking.add({
        pieces,
        panel,
        value: scored.value,
        damageMultiplier: scored.damageMultiplier,
        activeSets: summarizeActiveSets(pieces),
      });
      return;
    }

    const remaining = bySet
      ? bySet(index, deficits[0], deficits[1])
      : suffix.fromCounts(index, suitCounts);
    const multiplierUpper =
      damageSuitSuffix && damageEntries
        ? maxReachableDamageMultiplierFromCounts(suitCounts, damageSuitSuffix[index], damageEntries)
        : 1;
    if (
      !remaining ||
      cannotImprove(
        options.base,
        total,
        remaining,
        options.constraints,
        options.metric,
        ranking.threshold,
        multiplierUpper,
      ) ||
      productCannotImprove(index, total, remaining, ranking.threshold, multiplierUpper)
    )
      return;

    const needOnlyDeficit =
      distinctSets && setGroups.length === 0 && required === 6 - index && required > 0;
    const nextTotal = totals[index + 1];
    const slotList = preparedSlots[index];
    for (let i = 0; i < slotList.length; i++) {
      const item = slotList[i];
      if (needOnlyDeficit && !isNeededSet(item.suitId, reqSets, deficits)) continue;
      addBonusInto(nextTotal, total, item.bonus);
      const prevCount = suitCounts.get(item.suitId) ?? 0;
      const nextCount = prevCount + 1;
      if (!fixedPair && item.effect && (nextCount === 2 || nextCount === 6)) {
        nextTotal[item.effect.key] += item.effect.value;
      }
      suitCounts.set(item.suitId, nextCount);
      chosen[index] = item.soul;
      visit(index + 1);
      if (prevCount === 0) suitCounts.delete(item.suitId);
      else suitCounts.set(item.suitId, prevCount);
      if (truncated) break;
    }
  }

  visit(0);
  return {
    result: ranking.results[0] ?? null,
    results: ranking.results,
    checked,
    truncated,
    incomplete,
  };
}
