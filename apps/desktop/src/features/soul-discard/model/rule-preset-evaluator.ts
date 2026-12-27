/** @file 封装 v2 引擎的 P1 极值保护、P2 逐套范围匹配、P3 三档分级评估及 6 级展示仲裁。 */
import type { SoulRecord } from '../../../shared/types/account-types';
import { discardUseValue } from './soul-kind';
import {
  SOUL_EFFECTIVE_ATTR_SET,
  type SoulRuleGroup,
  type SoulRulePreset,
  type SoulRuleTier,
} from './rule-preset-types';
import {
  evaluateSubstatsForKeys,
  type PrebuiltSubstatSets,
  type SoulRollProfile,
  type SubstatEvaluation,
} from './soul-substat-metrics';

export { groupMatchesScope, indexGroupsBySet } from './rule-preset-scope';

/** 单条规则组对一件御魂的评估结果（含三档初判分类与主属性强匹配标记）。 */
export interface GroupEvaluation {
  readonly group: SoulRuleGroup;
  readonly evalResult: SubstatEvaluation;
  readonly passed: boolean;
  readonly failReason: string | null;
  readonly failCategory: 'strong' | 'moderate' | null;
  readonly strong: boolean;
  readonly mainStatStrongMatch: boolean;
}

/**
 * P1 独立极值保护：真 17 / 极速线 / 头·命中尾·抵抗尾 / 任意单条有效副属性强化命中 ≥ N 次，优先豁免于瘸腿与同款冗余淘汰。
 * @param soul 御魂实例。
 * @param profile 原始强化剖面。
 * @param position 号位。
 * @param mainAttr 主属性键名。
 * @param preset 生效规则方案。
 * @returns 保护原因文案或 `null`。
 */
export function checkExtremeProtection(
  soul: SoulRecord,
  profile: SoulRollProfile,
  position: number | null,
  mainAttr: string | null,
  preset: SoulRulePreset,
): string | null {
  const { extremeProtection } = preset;
  const rawSpeed = soul.randomAttrs?.speedAdditionVal;
  const speed = typeof rawSpeed === 'number' && Number.isFinite(rawSpeed) ? rawSpeed : 0;
  if (extremeProtection.true17Speed && speed >= 17)
    return `真 17 极速保护（副速 ${speed.toFixed(2)}）`;
  if (speed >= extremeProtection.minSpeed)
    return `极速保护（副速 ${speed.toFixed(2)} ≥ ${extremeProtection.minSpeed}）`;
  const headTailMin = Math.max(12, extremeProtection.minSpeed - 1);
  if (extremeProtection.protectHeadTail && speed >= headTailMin) {
    if (position === 2 && mainAttr === 'speedAdditionVal')
      return `二号位速度头保护（副速 ${speed.toFixed(2)}）`;
    if (position === 4 && (mainAttr === 'debuffEnhance' || mainAttr === 'debuffResist'))
      return `四号位命/抗尾保护（副速 ${speed.toFixed(2)}）`;
  }
  let maxEffectiveSingle = 0;
  for (const sub of profile.substats) {
    if (SOUL_EFFECTIVE_ATTR_SET.has(sub.attrKey) && sub.upgradeCount > maxEffectiveSingle) {
      maxEffectiveSingle = sub.upgradeCount;
    }
  }
  if (maxEffectiveSingle >= extremeProtection.minSingleAttrUpgrades)
    return `单属性极限强化保护（单条有效副属性强化 +${maxEffectiveSingle} 次）`;
  return null;
}

/**
 * P3：结合档位初始腿数门槛与强化有效命中次数（0~5次）评估是否通过基础保留线，并区分 strong / moderate。
 * @param soul 御魂实例。
 * @param profile 原始强化剖面。
 * @param mainAttr 主属性键名。
 * @param group 目标规则组。
 * @param preset 生效规则方案。
 * @returns 规则组评估详情。
 */
export function evaluateSoulAgainstGroup(
  soul: SoulRecord,
  profile: SoulRollProfile,
  mainAttr: string | null,
  group: SoulRuleGroup,
  preset: SoulRulePreset,
  prebuiltSets?: PrebuiltSubstatSets,
): GroupEvaluation {
  const evalResult = evaluateSubstatsForKeys(
    profile,
    group.coreSubstats,
    group.generalSubstats,
    group.forbiddenSubstats,
    group.extremeSingleAttr,
    prebuiltSets,
  );
  const mainStatStrongMatch = Boolean(
    mainAttr &&
    SOUL_EFFECTIVE_ATTR_SET.has(mainAttr) &&
    !group.extremeSingleAttr &&
    (prebuiltSets
      ? prebuiltSets.effectiveSet.has(mainAttr)
      : group.coreSubstats.includes(mainAttr) || group.generalSubstats.includes(mainAttr)),
  );
  const { allow2Legs, allow3Legs, minKeepUpgrades } = preset.upgradePolicy;
  const eff = evalResult.effectiveUpgrades;
  const max = profile.maxPossibleUpgrades;
  const isFullHit = max > 0 && evalResult.wastedUpgrades === 0 && eff === max;
  const effMinKeep = group.extremeSingleAttr
    ? Math.max(minKeepUpgrades, group.minEffectiveUpgrades)
    : minKeepUpgrades;
  const requiredOk = group.requiredAllSubstats.every((key) => discardUseValue(soul, key) > 0);

  let failReason: string | null = null;
  let failCategory: 'strong' | 'moderate' | null = null;
  if (!requiredOk) {
    failReason = '缺少必含词条组合';
    failCategory = 'strong';
  } else if (evalResult.hasForbiddenUpgrade) {
    failReason = '强化命中排除副属性';
    failCategory = 'strong';
  } else if (profile.initialLegs === 2) {
    if (allow2Legs === 'never') {
      failReason = `2腿双瘸腿（当前档位不保留2腿，有效强化 ${eff}/${max} 次）`;
      failCategory = isFullHit ? 'moderate' : 'strong';
    } else if (allow2Legs === 'full-only' && !evalResult.isFullCoreHit) {
      failReason = isFullHit
        ? `2腿双瘸腿未全中核心（核心强化 ${evalResult.coreUpgrades}/${max} 次，需 ${max}/${max} 全中核心）`
        : `2腿双瘸腿未全中（有效强化 ${eff}/${max} 次，需 ${max}/${max} 全中核心）`;
      failCategory = 'strong';
    } else if (allow2Legs === 'normal' && eff < effMinKeep) {
      failReason = `有效强化 ${eff}/${max} 次（低于保留线 ${effMinKeep} 次）`;
      failCategory = 'strong';
    }
  } else if (profile.initialLegs === 3) {
    if (allow3Legs === 'never') {
      failReason = `3腿单瘸腿（当前档位仅保留满4腿，有效强化 ${eff}/${max} 次）`;
      failCategory = isFullHit ? 'moderate' : 'strong';
    } else if (allow3Legs === 'full-only' && !isFullHit) {
      failReason = `3腿单瘸腿未全中（有效强化 ${eff}/${max} 次，需 ${max}/${max} 全中）`;
      failCategory = eff >= effMinKeep ? 'moderate' : 'strong';
    } else if (allow3Legs === 'normal' && eff < effMinKeep) {
      failReason = `有效强化 ${eff}/${max} 次（低于保留线 ${effMinKeep} 次）`;
      failCategory = 'strong';
    }
  } else if (eff < effMinKeep) {
    failReason = `有效强化 ${eff}/${max} 次（低于保留线 ${effMinKeep} 次）`;
    failCategory = effMinKeep > 1 && eff === effMinKeep - 1 ? 'moderate' : 'strong';
  }

  return {
    group,
    evalResult,
    passed: failReason === null,
    failReason,
    failCategory,
    strong: failCategory === 'strong',
    mainStatStrongMatch,
  };
}

function tierRank(tier: SoulRuleTier | undefined): number {
  return tier === 'L1' ? 0 : tier === 'L3' ? 2 : 1;
}

/**
 * 6 级展示仲裁排序：
 * ① passed 优先 → ② effectiveUpgrades 高者绝对优先 → ③ 非 extremeSingleAttr 优先 →
 * ④ tierRank（L1 < L2 < L3）→ ⑤ mainStatStrongMatch → ⑥ effectiveScore 高者优先。
 * @param a 评估结果 A。
 * @param b 评估结果 B。
 * @returns 排序差值。
 */
export function compareGroupEvaluations(a: GroupEvaluation, b: GroupEvaluation): number {
  if (a.passed !== b.passed) return a.passed ? -1 : 1;
  if (b.evalResult.effectiveUpgrades !== a.evalResult.effectiveUpgrades) {
    return b.evalResult.effectiveUpgrades - a.evalResult.effectiveUpgrades;
  }
  if (a.group.extremeSingleAttr !== b.group.extremeSingleAttr) {
    return a.group.extremeSingleAttr ? 1 : -1;
  }
  const tierDiff = tierRank(a.group.ruleTier) - tierRank(b.group.ruleTier);
  if (tierDiff !== 0) return tierDiff;
  if (a.mainStatStrongMatch !== b.mainStatStrongMatch) {
    return a.mainStatStrongMatch ? -1 : 1;
  }
  return b.evalResult.effectiveScore - a.evalResult.effectiveScore;
}
