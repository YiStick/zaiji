/** @file 规则组范围匹配、按套装名哈希建索引及候选组批量评估辅助模块。 */
import type { SoulRuleGroup } from './rule-preset-types';
import { buildSubstatKeySets, type PrebuiltSubstatSets } from './soul-substat-metrics';

/** 对一组候选规则池逐条执行范围匹配与评估回调，避免为每件御魂分配拼接数组。 */
export function collectMatchedGroups<T>(
  setCandidates: readonly SoulRuleGroup[] | undefined,
  globalGroups: readonly SoulRuleGroup[],
  setName: string,
  position: number | null,
  mainAttr: string | null,
  innateKey: string | null,
  evaluate: (group: SoulRuleGroup) => T,
): T[] {
  const results: T[] = [];
  if (setCandidates) {
    for (let i = 0; i < setCandidates.length; i++) {
      const g = setCandidates[i];
      if (groupMatchesScope(g, setName, position, mainAttr, innateKey)) results.push(evaluate(g));
    }
  }
  for (let i = 0; i < globalGroups.length; i++) {
    const g = globalGroups[i];
    if (groupMatchesScope(g, setName, position, mainAttr, innateKey)) results.push(evaluate(g));
  }
  return results;
}

/** 判断规则组是否覆盖该御魂的套装、号位主属性及首领固有属性。 */
export function groupMatchesScope(
  group: SoulRuleGroup,
  setName: string,
  position: number | null,
  mainAttr: string | null,
  innateKey: string | null,
): boolean {
  if (!group.enabled) return false;
  if (group.setNames.length > 0 && !group.setNames.includes(setName)) return false;
  if (
    group.slotMainPairs.length > 0 &&
    !group.slotMainPairs.some((pair) => pair.slot === position && pair.main === mainAttr)
  )
    return false;
  if (group.innateStats.length > 0 && (!innateKey || !group.innateStats.includes(innateKey)))
    return false;
  return true;
}

/** 为单套方案的全部启用规则组建立按套装名哈希索引，同时预建每组副属性集合消除热循环分配。 */
export function indexGroupsBySet(groups: readonly SoulRuleGroup[]): {
  bySet: Map<string, SoulRuleGroup[]>;
  globalGroups: SoulRuleGroup[];
  setsByGroup: Map<SoulRuleGroup, PrebuiltSubstatSets>;
} {
  const bySet = new Map<string, SoulRuleGroup[]>();
  const globalGroups: SoulRuleGroup[] = [];
  const setsByGroup = new Map<SoulRuleGroup, PrebuiltSubstatSets>();
  for (const group of groups) {
    if (!group.enabled) continue;
    setsByGroup.set(
      group,
      buildSubstatKeySets(group.coreSubstats, group.generalSubstats, group.forbiddenSubstats),
    );
    if (group.setNames.length === 0) globalGroups.push(group);
    else {
      for (const name of group.setNames) {
        const list = bySet.get(name);
        if (list) list.push(group);
        else bySet.set(name, [group]);
      }
    }
  }
  return { bySet, globalGroups, setsByGroup };
}
