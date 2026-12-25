/** @file 提供 v2 +15 满级整理报告的多维度筛选与排序纯函数，覆盖严重度、号位、初始腿数、有效强化次数及套装/主属性/流派/代表式神联合检索。 */
import type { RuleEvaluationRow } from './rule-preset-engine';
import {
  SOUL_ATTR_LABELS,
  type DiscardSeverity,
  type SoulArchetypeCode,
} from './rule-preset-types';

/** v2 满级整理筛选条件状态。 */
export interface RuleDiscardFilters {
  /** 建议严重度过滤（'' 全部 / 'strong' 强烈建议 / 'moderate' 一般建议 / 'redundancy' 轻度·同款冗余）。 */
  severity: '' | DiscardSeverity;
  /** 号位过滤（'' 或 '1'..'6'）。 */
  position: string;
  /** 初始底子腿数过滤（'' 全部 / '2' / '3' / '4'）。 */
  initialLegs: '' | '2' | '3' | '4';
  /** 有效强化次数过滤（'' 全部 / '0'..'5'）。 */
  effectiveUpgrades: '' | '0' | '1' | '2' | '3' | '4' | '5';
  /** 主属性字段名过滤（'' 不限）。 */
  mainAttr: string;
  /** 首领固有属性字段名过滤（'' 不限）。 */
  innateStat: string;
  /** 式神流派代码过滤（'' 不限 / 'A1'..'A14'）。 */
  archetype: '' | SoulArchetypeCode;
  /** 最佳匹配规则组编号过滤（'' 不限）。 */
  groupId: string;
  /** 联合关键词搜索（同时匹配套装名、主属性中文、命中流派名与代表式神名）。 */
  query: string;
  /** 排序方式：默认强烈弃置优先再按有效强化升序。 */
  sort: 'severity' | 'upgrades-asc' | 'upgrades-desc' | 'speed-desc';
}

/** 默认筛选条件：仅展示建议弃置候选，强烈建议弃置排前。 */
export const defaultRuleDiscardFilters: RuleDiscardFilters = {
  severity: '',
  position: '',
  initialLegs: '',
  effectiveUpgrades: '',
  mainAttr: '',
  innateStat: '',
  archetype: '',
  groupId: '',
  query: '',
  sort: 'severity',
};

/**
 * 判断当前满级整理筛选条件是否偏离默认状态（用于控制「重置筛选」按钮显隐）。
 * @param filters 当前筛选条件对象。
 * @returns 任一维度、搜索词或排序非默认时返回 true。
 */
export function hasActiveRuleDiscardFilters(filters: RuleDiscardFilters): boolean {
  return (
    filters.severity !== defaultRuleDiscardFilters.severity ||
    filters.position !== defaultRuleDiscardFilters.position ||
    filters.initialLegs !== defaultRuleDiscardFilters.initialLegs ||
    filters.effectiveUpgrades !== defaultRuleDiscardFilters.effectiveUpgrades ||
    filters.mainAttr !== defaultRuleDiscardFilters.mainAttr ||
    filters.innateStat !== defaultRuleDiscardFilters.innateStat ||
    filters.archetype !== defaultRuleDiscardFilters.archetype ||
    filters.groupId !== defaultRuleDiscardFilters.groupId ||
    filters.query.trim() !== '' ||
    filters.sort !== defaultRuleDiscardFilters.sort
  );
}

/** 校验筛选条件中的号位与强化次数输入边界。@param filters 当前筛选条件。@returns 中文提示或 `null`。 */
export function ruleFilterError(filters: RuleDiscardFilters): string | null {
  if (filters.position && !/^[1-6]$/.test(filters.position)) return '号位须为 1–6 或不限';
  if (filters.effectiveUpgrades && !/^[0-5]$/.test(filters.effectiveUpgrades))
    return '有效强化次数须为 0–5 或不限';
  return null;
}

/** 判断单行结果是否命中套装/主属性/流派/代表式神联合关键词。@param row 结果行。@param query 小写关键词。@returns 是否命中。 */
function matchesQuery(row: RuleEvaluationRow, query: string): boolean {
  if (row.setName.toLowerCase().includes(query)) return true;
  const mainLabel = row.mainAttr ? (SOUL_ATTR_LABELS[row.mainAttr] ?? row.mainAttr) : '';
  if (mainLabel.toLowerCase().includes(query)) return true;
  if (row.bestGroupName?.toLowerCase().includes(query)) return true;
  if (row.bestArchetype?.toLowerCase().includes(query)) return true;
  if (row.bestArchetypeName?.toLowerCase().includes(query)) return true;
  return row.bestHeroes.some((hero) => hero.toLowerCase().includes(query));
}

/**
 * 按多维条件过滤并排序 v2 规则引擎分析结果，不修改原始分析数据。
 * @param rows 规则引擎输出的全量条目。
 * @param filters 当前视图筛选条件。
 * @param manuallyKept 用户本次手动保留的 UID 列表。
 * @returns 排序后的展示条目数组。
 */
export function filterRuleRows(
  rows: readonly RuleEvaluationRow[],
  filters: RuleDiscardFilters,
  manuallyKept: readonly string[] = [],
): RuleEvaluationRow[] {
  if (ruleFilterError(filters)) return [];
  const keptSet = new Set(manuallyKept);
  const query = filters.query.trim().toLowerCase();
  const targetPos = filters.position ? Number(filters.position) : null;
  const targetLegs = filters.initialLegs ? Number(filters.initialLegs) : null;
  const targetUpgrades =
    filters.effectiveUpgrades !== '' ? Number(filters.effectiveUpgrades) : null;

  const filtered = rows.filter((row) => {
    if (keptSet.has(row.uid)) return false;
    if (row.status !== 'candidate') return false;
    if (filters.severity && row.discardCategory !== filters.severity) return false;
    if (targetPos !== null && row.position !== targetPos) return false;
    if (targetLegs !== null && row.initialLegs !== targetLegs) return false;
    if (targetUpgrades !== null && row.effectiveUpgrades !== targetUpgrades) return false;
    if (filters.mainAttr && row.mainAttr !== filters.mainAttr) return false;
    if (filters.innateStat && row.innateAttr?.key !== filters.innateStat) return false;
    if (filters.archetype && row.bestArchetype !== filters.archetype) return false;
    if (filters.groupId && row.bestGroupId !== filters.groupId) return false;
    if (query && !matchesQuery(row, query)) return false;
    return true;
  });

  return filtered.sort((a, b) => {
    if (filters.sort === 'speed-desc') {
      const rawA = a.soul.randomAttrs?.speedAdditionVal;
      const rawB = b.soul.randomAttrs?.speedAdditionVal;
      const speedA = typeof rawA === 'number' && Number.isFinite(rawA) ? rawA : 0;
      const speedB = typeof rawB === 'number' && Number.isFinite(rawB) ? rawB : 0;
      return speedB - speedA;
    }
    if (filters.sort === 'upgrades-asc')
      return (a.effectiveUpgrades ?? 99) - (b.effectiveUpgrades ?? 99);
    if (filters.sort === 'upgrades-desc')
      return (b.effectiveUpgrades ?? -1) - (a.effectiveUpgrades ?? -1);
    const rank = (r: RuleEvaluationRow) =>
      r.discardCategory === 'strong' ? 0 : r.discardCategory === 'moderate' ? 1 : 2;
    const diff = rank(a) - rank(b);
    if (diff !== 0) return diff;
    return (a.effectiveUpgrades ?? 99) - (b.effectiveUpgrades ?? 99);
  });
}
