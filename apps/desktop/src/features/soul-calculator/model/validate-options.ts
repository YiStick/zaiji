/** @file 提交前校验表单，支持具体套装、属性 2 件套及首领 2 件套，错误不清除旧结果。 */
import type { SetRule } from './recipe-types';
import type { SearchOptions } from './search-types';
import { constraintError } from './constraint-validation';
import { validSetGroupDirections } from './set-groups';

/**
 * 校验单人计算参数与套装配方。
 * @param options 实际搜索参数。
 * @param sets 包含方向和按方向标记的表单套装规则。
 * @returns 中文错误提示；合法时返回空字符串。
 */
export function validateOptions(options: SearchOptions, sets: SetRule[]): string {
  if (
    sets.some(
      (set) =>
        !set.anyInDirection && set.direction !== '全部' && set.direction !== '散件' && !set.id,
    )
  )
    return '请选择套装方向对应的具体御魂。';
  const groupRules = options.setGroups ?? [];
  if (
    groupRules.some(
      (group) =>
        !validSetGroupDirections.includes(group.direction) ||
        (group.count !== 2 && group.count !== 4),
    )
  )
    return '按方向选择的套装要求无效，请选择有效的两件套或首领方向。';
  const concreteTotal = options.sets.reduce((sum, set) => sum + set.count, 0);
  const groupTotal = groupRules.reduce((sum, group) => sum + group.count, 0);
  if (
    new Set(options.sets.map((set) => set.id)).size !== options.sets.length ||
    concreteTotal + groupTotal > 6
  )
    return '套装不能重复，所需件数之和不能超过六件。';
  /** 表单即时反馈与提交复用同一校验结果。 */
  const rangeProblem = constraintError(options.constraints);
  if (rangeProblem) return rangeProblem;
  if (
    Object.values(options.base).some((value) => !Number.isFinite(value) || value < 0) ||
    ['attack', 'hp', 'defense', 'speed', 'critDamage'].some(
      (key) => options.base[key as keyof typeof options.base] <= 0,
    )
  )
    return '请先填写式神不穿御魂时的基础面板。';
  if (Object.values(options.extra).some((value) => !Number.isFinite(value) || value < 0))
    return '额外加成必须为有效的非负数。';
  return '';
}
