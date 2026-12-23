/** @file 属性限制即时校验，由卡片反馈和计算提交共用。 */
import type { Constraint } from './search-types';

/** 校验属性范围。@param rules 已填写的限制。@returns 中文错误；合法时为空。 */
export function constraintError(rules: readonly Constraint[]): string {
  if (new Set(rules.map((rule) => rule.metric)).size !== rules.length)
    return '每个属性只能设置一条限制。';
  if (
    rules.some(
      (rule) =>
        (rule.min != null && !Number.isFinite(rule.min)) ||
        (rule.max != null && !Number.isFinite(rule.max)) ||
        (rule.min != null && rule.max != null && rule.min > rule.max),
    )
  )
    return '属性下限不能大于上限，且必须为有效数值。';
  return '';
}
