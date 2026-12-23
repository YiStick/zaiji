/** @file 从真实事件核算满级结构手数；缺失或不完整资料不反推、不补零。 */
import type { SoulRecord } from '../../../shared/types/account-types';
import { getSoulEnhancementCounts } from '../../souls/scoring';
import { knownAttributeKeys, scorePurposes } from './score-purposes';

/** 校验属性字典的数值与键名。@param attrs 原始属性。@returns 是否可计算。 */
export function validAttributes(attrs: SoulRecord['baseAttrs']): attrs is Record<string, number> {
  return (
    !!attrs &&
    Object.entries(attrs).every(
      ([key, value]) =>
        knownAttributeKeys.has(key) &&
        typeof value === 'number' &&
        Number.isFinite(value) &&
        value > 0,
    )
  );
}

/** 核对评分前提并给出可理解的原因。@param soul 满级御魂。@returns 无问题时为空，否则说明缺失资料。 */
export function structureScoreIssue(soul: SoulRecord): string | null {
  /** attrs、rolls 与 counts 分别保存实际副属性、原始事件及提升次数。 */
  const attrs = soul.randomAttrs;
  const rolls = soul.randomAttrRolls;
  const counts = getSoulEnhancementCounts(attrs, rolls);
  if (soul.strongLevel !== 15) return '仅为 +15 满级御魂计算此项评分';
  if (!attrs) return '副属性未读取，请重新读取角色';
  if (!validAttributes(attrs) || !Object.keys(attrs).length || Object.keys(attrs).length > 4)
    return '副属性名称或数值异常，暂不能评分';
  if (!Array.isArray(rolls)) return '缺少副属性生成与强化记录，请重新读取角色';
  if (rolls.length < 7 || rolls.length > 9) return '副属性生成与强化记录不完整，暂不能评分';
  if (
    !counts ||
    Object.values(counts).some((count) => count > 5) ||
    rolls.some(
      (roll: unknown) => !Array.isArray(roll) || typeof roll[1] !== 'number' || roll[1] <= 0,
    )
  )
    return '副属性与强化记录不一致，暂不能评分';
  return null;
}

/** 核算所有初筛用途；主副同名按各自真实记录处理。@param soul 满级御魂。@returns 精确分数，或资料不足标记。 */
export function structureScores(soul: SoulRecord): Readonly<Record<string, number>> | null {
  if (structureScoreIssue(soul)) return null;
  /** counts 已经完整校验；只计算副属性事件，不把同名主属性加入评分。 */
  const counts = getSoulEnhancementCounts(soul.randomAttrs, soul.randomAttrRolls)!;
  return Object.fromEntries(
    scorePurposes.map((purpose) => [
      purpose.id,
      purpose.keys.reduce(
        (sum, key) => sum + (Object.hasOwn(counts, key) ? counts[key] + 1 : 0),
        0,
      ),
    ]),
  );
}
