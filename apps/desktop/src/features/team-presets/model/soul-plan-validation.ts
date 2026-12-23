/** @file 校验游戏御魂方案库快照，保留真实空库及未知绑定的区别。 */
import type { SavedSoulPlan, SavedSoulPlanGroup } from '../../../shared/types/soul-plan-types';

/** 判定外部对象能否按字段读取。@param value 原始记录。@returns 是否为非空对象。 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** 判定稳定的游戏实例编号。@param value 待读取的编号。@returns 是否为有效字符串。 */
function isId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

/** 判定原始方案槽号。@param value 原始序号。@returns 是否为有效的正整数。 */
function isPlanIndex(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

/** 校验一条方案。@param value 来自原生或历史档案的记录。@returns 是否满足配装契约。 */
function isSavedSoulPlan(value: unknown): value is SavedSoulPlan {
  if (!isRecord(value)) return false;
  return (
    isPlanIndex(value.index) &&
    (value.name === null || typeof value.name === 'string') &&
    Array.isArray(value.uids) &&
    value.uids.length <= 6 &&
    value.uids.every((uid: unknown) => uid === null || isId(uid)) &&
    (value.bindings === null ||
      (Array.isArray(value.bindings) &&
        value.bindings.every(
          (binding: unknown) => isRecord(binding) && isId(binding.heroUid) && isId(binding.teamId),
        )))
  );
}

/** 校验完整方案库。@param value 原始快照字段。@returns 原顺序方案数组或未知状态。 */
export function parseSoulPlans(value: unknown): readonly SavedSoulPlan[] | null {
  if (!Array.isArray(value) || !value.every(isSavedSoulPlan)) return null;
  /** indices 是原始方案槽号，重复会导致方案列表与详情错配。 */
  const indices = new Set(value.map((plan) => plan.index));
  return indices.size === value.length ? value : null;
}

/** 校验单个游戏分组。@param value 原始记录。@returns 是否可以按原顺序展示。 */
function isSoulPlanGroup(value: unknown): value is SavedSoulPlanGroup {
  return (
    isRecord(value) &&
    isId(value.id) &&
    typeof value.name === 'string' &&
    Array.isArray(value.planIndices) &&
    value.planIndices.every(isPlanIndex) &&
    new Set(value.planIndices).size === value.planIndices.length
  );
}

/** 校验分组与库内引用。@param value 原始分组。@param indices 库内的方案编号。@returns 原分组或未读取状态。 */
export function parseSoulPlanGroups(
  value: unknown,
  indices: ReadonlySet<number>,
): readonly SavedSoulPlanGroup[] | null {
  if (!Array.isArray(value) || !value.every(isSoulPlanGroup)) return null;
  if (new Set(value.map((group) => group.id)).size !== value.length) return null;
  return value.every((group) => group.planIndices.every((index) => indices.has(index)))
    ? value
    : null;
}
