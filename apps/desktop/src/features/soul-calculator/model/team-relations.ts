/** @file 核验跨成员面板关系，严格边界不被显示取整或浮点容差放宽。 */
import { emptyBonus } from './panel';
import type { LoadoutEvaluation, TeamRelation } from './evaluation-types';

/** 校验关系输入。@param rules 跨成员条件。@param ids 已定义任务。@returns 输入是否完整合法。 */
export function validTeamRelations(rules: TeamRelation[], ids: Set<string>): boolean {
  return rules.every(
    (rule) =>
      ids.has(rule.left) &&
      ids.has(rule.right) &&
      Object.hasOwn(emptyBonus, rule.leftStat) &&
      !rule.leftStat.endsWith('Rate') &&
      Object.hasOwn(emptyBonus, rule.rightStat) &&
      !rule.rightStat.endsWith('Rate') &&
      ['gt', 'gte', 'lt', 'lte'].includes(rule.operator) &&
      Number.isFinite(rule.scale ?? 1) &&
      Number.isFinite(rule.offset ?? 0),
  );
}

/**
 * 检查已分配两端的条件；尚未分配的一端在后续分支判断。
 * @param selected 当前前缀。
 * @param rules 明确使用同一面板阶段的关系。
 * @returns 已具备两端的关系是否全部成立。
 */
export function matchesTeamRelations(
  selected: Map<string, LoadoutEvaluation>,
  rules: TeamRelation[],
): boolean {
  return rules.every((rule) => {
    /** left、right 为当前实际选择，缺一端不预先假设其数值。 */
    const left = selected.get(rule.left)?.panel;
    const right = selected.get(rule.right)?.panel;
    if (!left || !right) return true;
    /** target 可明确表示严格最高、配速间隔或攻防比例。 */
    const value = left[rule.leftStat];
    const target = right[rule.rightStat] * (rule.scale ?? 1) + (rule.offset ?? 0);
    if (!Number.isFinite(target)) return false;
    if (rule.operator === 'gt') return value > target;
    if (rule.operator === 'gte') return value >= target;
    if (rule.operator === 'lt') return value < target;
    return value <= target;
  });
}
