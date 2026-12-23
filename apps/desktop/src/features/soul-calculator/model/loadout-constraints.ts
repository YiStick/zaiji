/** @file 解释六件配装未达到的具体条件，保留实际值，不用高目标分数覆盖缺口。 */
import type { SoulRecord } from '../../../shared/types/account-types';
import { soulPosition, soulStar } from '../../souls/souls';
import { evaluationUid } from './evaluation-identity';
import { metricValue } from './search-attributes';
import { matchesConstraints } from './search-leaf';
import type { SearchResult } from './search-types';
import type { EvaluationProfile } from './evaluation-types';
import { matchesSetRules } from './set-groups';
import { normalizeUidSet } from './soul-filters';

/**
 * 列出全部可确定的硬条件缺口。
 * @param result 已重算的六件面板。
 * @param profile 相同任务的全部约束。
 * @returns 可复核的具体缺口；不按界面显示精度放宽条件。
 */
export function loadoutConstraintReasons(
  result: SearchResult,
  profile: EvaluationProfile,
): string[] {
  const reasons: string[] = [];
  const options = profile.options;
  const excludedSet = normalizeUidSet(options.excludedUids);
  const allowedSet = normalizeUidSet(options.allowedUids);
  for (const rule of options.constraints) {
    if (!matchesConstraints(result.panel, [rule])) {
      reasons.push(
        `${rule.metric} 实际 ${metricValue(result.panel, rule.metric)}，要求区间 ${rule.min ?? '不限'} 至 ${rule.max ?? '不限'}`,
      );
    }
  }
  for (const set of options.sets) {
    const count = result.pieces.filter((piece) => String(piece.suitId) === set.id).length;
    if (count < set.count) {
      reasons.push(`套装 ${set.id} 实际 ${count} 件，至少需要 ${set.count} 件`);
    }
  }
  if (
    options.setGroups?.length &&
    !matchesSetRules(result.pieces, options.sets, options.setGroups)
  ) {
    const desc = options.setGroups
      .map((group) => `${group.direction}${group.count}件套`)
      .join('、');
    reasons.push(`未满足套装方向要求：${desc}`);
  }
  for (const piece of result.pieces) {
    const position = soulPosition(piece.equipId)!;
    const allowed = options.mainAttrs[position] ?? [];
    if (allowed.length && !allowed.some((key) => Object.hasOwn(piece.baseAttrs!, key))) {
      reasons.push(`${position} 号位主属性不在指定范围内`);
    }
    if (options.maxLevel && piece.strongLevel !== 15) {
      reasons.push(`${position} 号位未强化至 15 级`);
    }
    if (options.sixStarOnly && soulStar(piece.equipId) !== 6) {
      reasons.push(`${position} 号位不满足仅六星条件`);
    }
    const uid = evaluationUid(piece.uid);
    const isSelfAllowed = uid !== null && allowedSet.has(uid);
    if (uid !== null && excludedSet.has(uid)) {
      reasons.push(`${position} 号位使用了已排除御魂 ${uid}`);
    }
    if (options.unequippedOnly && !isSelfAllowed && piece.inHero !== false) {
      reasons.push(`${position} 号位不满足仅未装备条件`);
    }
    if (options.excludeInPlan && !isSelfAllowed && piece.inPlan === true) {
      reasons.push(`${position} 号位已在预设/方案中占用`);
    }
  }
  for (const uid of profile.requiredUids ?? []) {
    if (!result.pieces.some((piece: SoulRecord) => String(piece.uid) === uid)) {
      reasons.push(`缺少指定固定实例 ${uid}`);
    }
  }
  return reasons;
}
