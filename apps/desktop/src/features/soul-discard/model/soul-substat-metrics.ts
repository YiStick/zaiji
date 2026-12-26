/** @file 严格基于原始 `randomAttrRolls` 拆分初始腿数、有效强化提升次数与社区有效收益分，绝不数值反推。 */
import type { SoulRecord } from '../../../shared/types/account-types';
import { getSoulEnhancementCounts } from '../../souls/scoring';
import { structureScoreIssue } from './structure-score';

/** 任意御魂都视为有效副属性的通用词条键名（速度强化永不算歪）。 */
export const UNIVERSAL_EFFECTIVE_SUBSTAT_KEY = 'speedAdditionVal';

/** 单条副属性的完整强化与有效属性判定明细，供卡片逐条高亮展示。 */
export interface SoulSubstatDetail {
  /** 副属性字段键名。 */
  attrKey: string;
  /** 实际原始数值（保留完整精度）。 */
  value: number;
  /** 总出现次数（1 = 仅初始/开腿未强化，2 = 初始+1次强化，以此类推）。 */
  totalCount: number;
  /** 重复强化提升次数（`totalCount - 1`，范围 0–5）。 */
  upgradeCount: number;
  /** 是否属于当前规则组的有效属性（核心或一般）。 */
  isEffective: boolean;
  /** 是否属于当前规则组的核心有效属性。 */
  isCore: boolean;
  /** 是否属于当前规则组的雷区副属性。 */
  isForbidden: boolean;
}

/** 单件 +15 六星御魂的原始强化事件剖面。 */
export interface SoulRollProfile {
  /** 初始底子腿数（`rolls.length - 5`，2 = 2腿双瘸腿、3 = 3腿单瘸腿、4 = 4腿满腿）。 */
  initialLegs: 2 | 3 | 4;
  /** 满级最大可发生的有效强化提升次数（2腿上限3次、3腿上限4次、4腿上限5次）。 */
  maxPossibleUpgrades: number;
  /** 副属性总事件数（7、8 或 9）。 */
  totalEvents: number;
  /** 按副属性键索引的实际数值与次数记录。 */
  substats: ReadonlyArray<{
    attrKey: string;
    value: number;
    totalCount: number;
    upgradeCount: number;
  }>;
}

/** 针对某组有效属性集合计算出的零歧义强化指标。 */
export interface SubstatEvaluation {
  /** 有效属性集内的重复强化提升次数之和（0 .. maxPossibleUpgrades）。 */
  effectiveUpgrades: number;
  /** 仅核心有效属性集内的重复强化提升次数之和。 */
  coreUpgrades: number;
  /** 无效（歪掉）属性集内的重复强化提升次数之和（0 .. maxPossibleUpgrades）。 */
  wastedUpgrades: number;
  /** 社区通用有效收益分（生成+强化总次数，范围 0..9）。 */
  effectiveScore: number;
  /** 是否命中雷区副属性的重复强化。 */
  hasForbiddenUpgrade: boolean;
  /** 全部重复强化提升是否 100% 落在核心有效属性上且无歪次数。 */
  isFullCoreHit: boolean;
  /** 逐条副属性展示明细（与上述汇总分严格一致）。 */
  details: SoulSubstatDetail[];
}

/** 预构建的规则组副属性集合，避免在数千件御魂 × 多规则组循环中反复分配 Set。 */
export interface PrebuiltSubstatSets {
  readonly coreSet: ReadonlySet<string>;
  readonly effectiveSet: ReadonlySet<string>;
  readonly forbiddenSet: ReadonlySet<string>;
}

/** 一次性为单条规则组构建核心/有效/雷区副属性集合。 */
export function buildSubstatKeySets(
  coreKeys: readonly string[],
  generalKeys: readonly string[],
  forbiddenKeys: readonly string[] = [],
): PrebuiltSubstatSets {
  const coreSet = new Set(coreKeys);
  const effectiveSet = new Set(coreKeys);
  for (const key of generalKeys) effectiveSet.add(key);
  return { coreSet, effectiveSet, forbiddenSet: new Set(forbiddenKeys) };
}

/**
 * 从真实 +15 御魂的 `randomAttrs` 与 `randomAttrRolls` 提取零歧义强化剖面。
 * 若缺少原始事件或格式不合法则返回 `null`，绝不凭数值估算次数。
 * @param soul 满级御魂记录。
 * @param prevalidatedIssue 可选已前置校验的 `structureScoreIssue` 结果，传入时跳过重复校验。
 * @returns 原始强化剖面或 `null`。
 */
export function extractSoulRollProfile(
  soul: SoulRecord,
  prevalidatedIssue?: string | null,
): SoulRollProfile | null {
  const issue = prevalidatedIssue !== undefined ? prevalidatedIssue : structureScoreIssue(soul);
  if (issue !== null) return null;
  const attrs = soul.randomAttrs;
  const rolls = soul.randomAttrRolls;
  const counts = getSoulEnhancementCounts(attrs, rolls);
  if (!attrs || !Array.isArray(rolls) || !counts) return null;
  const legs = rolls.length - 5;
  if (legs !== 2 && legs !== 3 && legs !== 4) return null;
  const substats = Object.entries(attrs).map(([attrKey, rawValue]) => {
    const upgradeCount = counts[attrKey] ?? 0;
    const value = typeof rawValue === 'number' && Number.isFinite(rawValue) ? rawValue : 0;
    return {
      attrKey,
      value,
      totalCount: upgradeCount + 1,
      upgradeCount,
    };
  });
  const maxPossibleUpgrades = substats.reduce((sum, item) => sum + item.upgradeCount, 0);
  return {
    initialLegs: legs,
    maxPossibleUpgrades,
    totalEvents: rolls.length,
    substats,
  };
}

/**
 * 在单属性极限规则下选出得分最高的唯一胜出副属性（先比总出现次数，再比强化次数，最后优先核心词条）。
 * @param profile 强化剖面。
 * @param effectiveSet 允许参与竞争的有效属性集合。
 * @param coreSet 核心属性集合。
 * @returns 胜出的副属性键名或 `null`。
 */
function pickWinningExtremeAttr(
  profile: SoulRollProfile,
  effectiveSet: ReadonlySet<string>,
  coreSet: ReadonlySet<string>,
): string | null {
  let winner: {
    attrKey: string;
    totalCount: number;
    upgradeCount: number;
    isCore: boolean;
  } | null = null;
  for (const item of profile.substats) {
    if (!effectiveSet.has(item.attrKey)) continue;
    const isCore = coreSet.has(item.attrKey);
    if (
      !winner ||
      item.totalCount > winner.totalCount ||
      (item.totalCount === winner.totalCount && item.upgradeCount > winner.upgradeCount) ||
      (item.totalCount === winner.totalCount &&
        item.upgradeCount === winner.upgradeCount &&
        isCore &&
        !winner.isCore)
    ) {
      winner = {
        attrKey: item.attrKey,
        totalCount: item.totalCount,
        upgradeCount: item.upgradeCount,
        isCore,
      };
    }
  }
  return winner?.attrKey ?? null;
}

/**
 * 针对给定核心/一般/雷区属性集合计算有效强化提升次数、歪次数与社区收益分。
 * 常规规则下只要速度未列入雷区，一律自动视为有效属性（任何御魂强化到速度均不算歪）。
 * 严格保证数学不变量：`effectiveScore === Σ(isEffective ? totalCount : 0)`、
 * `effectiveUpgrades === Σ(isEffective ? upgradeCount : 0)`、`effectiveUpgrades + wastedUpgrades === maxPossibleUpgrades`。
 * @param profile 已核验的御魂强化剖面。
 * @param coreKeys 核心有效属性列表。
 * @param generalKeys 一般有效属性列表。
 * @param forbiddenKeys 雷区副属性列表。
 * @param extremeSingleAttr 是否按单属性极限口径计算（仅最高单属性计为有效）。
 * @returns 零歧义评分与逐条明细。
 */
export function evaluateSubstatsForKeys(
  profile: SoulRollProfile,
  coreKeys: readonly string[],
  generalKeys: readonly string[],
  forbiddenKeys: readonly string[] = [],
  extremeSingleAttr = false,
  prebuiltSets?: PrebuiltSubstatSets,
): SubstatEvaluation {
  const { coreSet, effectiveSet, forbiddenSet } =
    prebuiltSets ?? buildSubstatKeySets(coreKeys, generalKeys, forbiddenKeys);
  const winningSingleKey = extremeSingleAttr
    ? pickWinningExtremeAttr(profile, effectiveSet, coreSet)
    : null;
  const allowUniversalSpeed =
    !extremeSingleAttr && !forbiddenSet.has(UNIVERSAL_EFFECTIVE_SUBSTAT_KEY);

  let effectiveUpgrades = 0;
  let coreUpgrades = 0;
  let wastedUpgrades = 0;
  let effectiveScore = 0;
  let hasForbiddenUpgrade = false;

  const details: SoulSubstatDetail[] = profile.substats.map((item) => {
    const isUniversalSpeed =
      allowUniversalSpeed && item.attrKey === UNIVERSAL_EFFECTIVE_SUBSTAT_KEY;
    const isEffective = extremeSingleAttr
      ? item.attrKey === winningSingleKey
      : effectiveSet.has(item.attrKey) || isUniversalSpeed;
    const isCore = isEffective && (extremeSingleAttr ? true : coreSet.has(item.attrKey));
    const isForbidden = forbiddenSet.has(item.attrKey);
    if (isForbidden && item.upgradeCount > 0) hasForbiddenUpgrade = true;
    if (isEffective) {
      effectiveUpgrades += item.upgradeCount;
      effectiveScore += item.totalCount;
      if (isCore) coreUpgrades += item.upgradeCount;
    } else {
      wastedUpgrades += item.upgradeCount;
    }
    return { ...item, isEffective, isCore, isForbidden };
  });

  const isFullCoreHit =
    profile.maxPossibleUpgrades > 0 &&
    coreUpgrades === profile.maxPossibleUpgrades &&
    wastedUpgrades === 0 &&
    !hasForbiddenUpgrade;

  return {
    effectiveUpgrades,
    coreUpgrades,
    wastedUpgrades,
    effectiveScore,
    hasForbiddenUpgrade,
    isFullCoreHit,
    details,
  };
}
