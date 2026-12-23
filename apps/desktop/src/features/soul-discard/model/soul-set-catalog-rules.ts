/** @file 聚合全量 78 套御魂逐套式神流派规则与 8 条 L3 同主属性双叠兜底，提供不可变静态底座与克隆入口。 */
import { buildA14FallbackGroups } from './soul-archetypes';
import { buildControlSetRuleGroups } from './soul-set-rules-control';
import { buildOffenseSetRuleGroups } from './soul-set-rules-offense';
import { buildSpecialSetRuleGroups } from './soul-set-rules-special';
import { buildSupportSetRuleGroups } from './soul-set-rules-support';
import type { SoulRuleGroup } from './rule-preset-types';

/** 进程级静态只读 78 套规则模板缓存，避免每次读写方案重复构造 280+ 条规则。 */
const CATALOG_TEMPLATE: readonly SoulRuleGroup[] = [
  ...buildOffenseSetRuleGroups(),
  ...buildSupportSetRuleGroups(),
  ...buildControlSetRuleGroups(),
  ...buildSpecialSetRuleGroups(),
  ...buildA14FallbackGroups(),
];

/** 按规则编号建立的静态底座快速查询表，供紧凑增量持久化计算差量使用。 */
export const CATALOG_GROUP_BY_ID: ReadonlyMap<string, SoulRuleGroup> = new Map(
  CATALOG_TEMPLATE.map((group) => [group.id, group]),
);

/** 返回全量 78 套逐套规则组的深拷贝（供内存方案自由编辑而不污染静态底座）。@returns 规则组数组。 */
export function createCatalogRuleGroups(): SoulRuleGroup[] {
  return CATALOG_TEMPLATE.map((group) => structuredClone(group));
}

/** 返回只读静态 78 套规则组总数。@returns 规则条数。 */
export function catalogRuleGroupCount(): number {
  return CATALOG_TEMPLATE.length;
}
