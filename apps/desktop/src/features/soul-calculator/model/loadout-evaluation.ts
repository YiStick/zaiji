/** @file 重新核算六件配装和硬条件，为单式神提升及队伍候选提供一致依据。 */
import soulCatalog from '../../../shared/catalog/data/soul-catalog.json';
import { suitDirections } from '../../../shared/catalog/soul-directions';
import type { SoulRecord } from '../../../shared/types/account-types';
import { soulPosition } from '../../souls/souls';
import { emptyBonus } from './panel';
import { evaluateCombination } from './search-combination';
import { keys, objectiveMetricScore, soulBonus } from './search-attributes';
import { validSetGroupDirections } from './set-groups';
import { evaluationUid } from './evaluation-identity';
import { loadoutConstraintReasons } from './loadout-constraints';
import type { EvaluationProfile, LoadoutEvaluation } from './evaluation-types';

/**
 * 按同一任务重新核算，不信任外部传入的目标值或舍入面板。
 * @param pieces 六件原始御魂。
 * @param profile 同一快照与同一式神任务。
 * @returns 面板、可行性和解释；尚未支持助势完整六件面板。
 */
export function evaluateLoadout(
  pieces: SoulRecord[],
  profile: EvaluationProfile,
): LoadoutEvaluation {
  /** result 先保留归属，任何缺失都不伪造为零面板。 */
  const result: LoadoutEvaluation = {
    status: 'invalid',
    profileId: profile.id,
    snapshotId: profile.snapshotId,
    scope: 'panel',
    pieces,
    uids: [],
    panel: null,
    score: null,
    reasons: [],
  };
  /** 标记失败。@param status 失败类型。@param reason 具体原因。@returns 独立核算结果。 */
  const fail = (status: LoadoutEvaluation['status'], reason: string) => {
    result.status = status;
    result.reasons.push(reason);
    return result;
  };
  /** options 为旧计算器已有的精确面板契约。 */
  const options = profile.options;
  if (!profile.id.trim() || !profile.snapshotId.trim())
    return fail('invalid', '缺少任务或快照标识');
  if (
    Object.values(options.base).some((value) => !Number.isFinite(value)) ||
    Object.keys(emptyBonus).some(
      (key) => !Number.isFinite(options.extra[key as keyof typeof emptyBonus]),
    )
  )
    return fail('invalid', '基础或额外属性非法');
  if (
    options.constraints.some(
      (rule) =>
        (rule.min !== null && !Number.isFinite(rule.min)) ||
        (rule.max !== null && !Number.isFinite(rule.max)) ||
        (rule.min !== null && rule.max !== null && rule.min > rule.max),
    )
  )
    return fail('invalid', '属性限制非法');
  if (
    options.sets.some(
      (rule) => !rule.id || !Number.isInteger(rule.count) || rule.count < 0 || rule.count > 6,
    ) ||
    (options.setGroups ?? []).some(
      (group) =>
        !validSetGroupDirections.includes(group.direction) ||
        (group.count !== 2 && group.count !== 4),
    )
  )
    return fail('invalid', '套装件数非法');
  if (pieces.length !== 6) return fail('incomplete', '需要六个位置的完整御魂');
  /** ids、positions 同时检查真实实例和实际位置，不能只检查数组长度。 */
  const ids = pieces.map((piece) => evaluationUid(piece.uid));
  const positions = pieces.map((piece) => soulPosition(piece.equipId));
  if (ids.some((id) => id === null)) return fail('incomplete', '御魂实例身份缺失或不安全');
  result.uids = ids as string[];
  if (new Set(ids).size !== 6) return fail('invalid', '同一实例不能重复占位');
  if (positions.some((position) => position === null) || new Set(positions).size !== 6)
    return fail('invalid', '位置缺失或重复');
  /** known 与 attributeNames 用于拒绝尚不能完整解释的资料。 */
  const known: Record<string, string> = soulCatalog;
  const attributeNames = new Set(Object.values(keys));
  for (const piece of pieces) {
    if (!Object.hasOwn(known, String(piece.suitId)))
      return fail('incomplete', '未知套装不能生成完整评分');
    if (!piece.baseAttrs || Object.keys(piece.baseAttrs).length === 0)
      return fail('incomplete', '缺少实际主属性');
    if (
      piece.strongLevel == null ||
      !Number.isInteger(piece.strongLevel) ||
      piece.strongLevel < 0 ||
      piece.strongLevel > 15
    )
      return fail('incomplete', '强化等级缺失或非法');
    if (
      [...Object.keys(piece.baseAttrs ?? {}), ...Object.keys(piece.randomAttrs ?? {})].some(
        (key) => !attributeNames.has(key),
      )
    )
      return fail('incomplete', '存在未支持的属性');
  }
  if (
    pieces.every((piece) => String(piece.suitId) === String(pieces[0].suitId)) &&
    suitDirections['助势御魂'].includes(known[String(pieces[0].suitId)])
  )
    return fail('incomplete', '助势六件面板效果尚未完整支持');
  /** ordered 包含经过真实属性映射的六件，不使用候选缓存的分数。 */
  const ordered = pieces.map((soul) => ({ soul, bonus: soulBonus(soul) }));
  if (ordered.some((item) => item.bonus === null))
    return fail('incomplete', '主副属性或首领固有属性缺失');
  /** evaluated 复用现有公式，防止提升报告另建不一致的面板算法。 */
  const evaluated = evaluateCombination(
    ordered as Parameters<typeof evaluateCombination>[0],
    options,
  );
  result.panel = evaluated.panel;
  /** target 只提供明确支持的面板目标与普通暴击期望，不替代专属技能模型。 */
  const target = profile.target;
  if (target.kind === 'ordinary-expectation') {
    if (!Number.isFinite(target.critBonus)) return fail('invalid', '额外暴击参数非法');
    /** critical 只截取普通事件概率，原始溢出暴击继续保留。 */
    const critical = Math.max(0, Math.min(1, evaluated.panel.crit + target.critBonus));
    result.score =
      evaluated.panel[target.source] * (1 - critical + critical * evaluated.panel.critDamage);
  } else {
    result.score = objectiveMetricScore(evaluated.panel, evaluated.pieces, {
      metric: target.metric,
      damageBonusMode: options.damageBonusMode,
      damageBonusOptions: options.damageBonusOptions,
    }).value;
  }
  if (
    Object.values(evaluated.panel).some((value) => !Number.isFinite(value)) ||
    !Number.isFinite(result.score)
  )
    return fail('invalid', '面板或目标结果非法');
  /** 每一条缺口都能与原任务核对，高分不能覆盖不合规。 */
  result.reasons = loadoutConstraintReasons(evaluated, profile);
  if (result.reasons.length) {
    result.status = 'infeasible';
    return result;
  }
  result.status = 'valid';
  return result;
}
