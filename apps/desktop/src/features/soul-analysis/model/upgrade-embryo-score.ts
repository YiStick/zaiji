/** @file 0~14 级胚子强化潜力评估与副属性手数核算辅助模块。 */
import type { SoulRecord } from '../../../shared/types/account-types';
import type { AnalyzableSoul, ParsedRollInfo } from './soul-buckets';
import { parseSoulRollInfo } from './soul-buckets';
import type { EmbryoRecommendation } from './upgrade-advisor-types';
import { formatInnateAttrLabel, formatMainAttrLabel } from './upgrade-attr-rules';

export {
  checkRadarEmbryoAttrs,
  deriveEmbryoAttrConstraints,
  formatInnateAttrLabel,
  formatMainAttrLabel,
  matchesEmbryoAttrConstraints,
  resolveUpgradeConstraints,
} from './upgrade-attr-rules';

/** 副属性量纲归一化分母（仅用于同手数比较副属性数值质量，不冒充官方成长系数）。 */
const ATTR_UNIT_SCALE: Readonly<Record<string, number>> = {
  speedAdditionVal: 2.7,
  critRateAdditionVal: 0.027,
  critPowerAdditionVal: 0.036,
  attackAdditionRate: 0.027,
  maxHpAdditionRate: 0.027,
  defenseAdditionRate: 0.027,
  debuffEnhance: 0.036,
  debuffResist: 0.036,
};

/** 单件御魂在核心属性上的有效腿数与强化手数拆分结果。 */
export interface EffectiveStatBreakdown {
  /** 当前存在的有效核心副属性腿数（0~4）。 */
  readonly validLegs: number;
  /** 强化命中核心副属性的手数（0~5，不含初始副属性）。 */
  readonly upgradeHits: number;
  /** 有效腿数 + 强化已中手数的综合总事件数（仅用于内部短板排序与超越基准比较）。 */
  readonly totalEvents: number;
}

/**
 * 核算单件御魂在 `focusKeys` 上的有效腿数（0~4）与强化已中手数（0~5，不含初始副属性）。
 * @param soul 原始记录。
 * @param keys 核心键名。
 * @param preParsedRollInfo 可选已预解析的强化剖面（传入时避免重复调用 `parseSoulRollInfo`）。
 * @returns 有效腿数与强化手数拆分，缺失强化记录返回 null。
 */
export function effectiveStatsOf(
  soul: SoulRecord,
  keys: readonly string[],
  preParsedRollInfo?: ParsedRollInfo | null,
): EffectiveStatBreakdown | null {
  const info = preParsedRollInfo !== undefined ? preParsedRollInfo : parseSoulRollInfo(soul);
  if (!info) return null;
  let validLegs = 0;
  let upgradeHits = 0;
  for (const key of keys) {
    if (Object.hasOwn(info.counts, key)) {
      validLegs += 1;
      upgradeHits += info.counts[key];
    }
  }
  return { validLegs, upgradeHits, totalEvents: validLegs + upgradeHits };
}

/**
 * 核算单颗胚子已强化手数中歪到非核心副属性的次数（不含开新腿步骤）。
 * @param counts 各副属性重复强化次数映射。
 * @param focusKeys 当前关注的有效副属性键列表。
 * @returns 强化歪掉的手数（0~5）。
 */
export function countMissedBoosts(
  counts: Readonly<Record<string, number>>,
  focusKeys: readonly string[],
): number {
  const validSet = new Set(focusKeys);
  let missed = 0;
  for (const [key, count] of Object.entries(counts)) {
    if (!validSet.has(key)) missed += count;
  }
  return missed;
}

/**
 * 构造面向玩家的胚子推荐理由，严格区分初始/当前有效腿数与 0~5 手强化次数（不含初始副属性）。
 * @param initialLegs 初始腿数（2/3/4）。
 * @param level 当前强化等级（0~14）。
 * @param validLegs 当前有效副属性腿数。
 * @param currentHits 已强化命中有效副属性的手数（0~5）。
 * @param remainingUpgrades 剩余可强化次数。
 * @param maxReachableHits 理论最多可命中有效副属性的手数（0~5）。
 * @returns 面向玩家的标准化中文说明文案。
 */
export function formatEmbryoReason(
  initialLegs: 2 | 3 | 4,
  level: number,
  validLegs: number,
  currentHits: number,
  remainingUpgrades: number,
  maxReachableHits: number,
): string {
  if (validLegs === 0) {
    return `${initialLegs}腿 +${level} · 尚有空腿 · 强化 0/5 手（还剩 ${remainingUpgrades} 次，最多可中 ${maxReachableHits} 手）`;
  }
  if (level < 3) {
    return `${initialLegs}腿 +${level} · 初始 ${validLegs} 有效腿 · 强化 ${currentHits}/5 手（最多可中 ${maxReachableHits} 手）`;
  }
  return `${initialLegs}腿 +${level} · ${validLegs} 有效腿 · 强化 ${currentHits}/5 手（还剩 ${remainingUpgrades} 次，最多可中 ${maxReachableHits} 手）`;
}

/** 核算单件副属性在 `focusKeys` 上的归一化数值分。@param attrs 副属性字典。@param keys 核心键名。@returns 归一化得分。 */
export function focusValueScore(
  attrs: Record<string, unknown> | null | undefined,
  keys: readonly string[],
): number {
  if (!attrs || typeof attrs !== 'object') return 0;
  let sum = 0;
  for (const key of keys) {
    const raw = attrs[key];
    if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
      sum += raw / (ATTR_UNIT_SCALE[key] ?? 1);
    }
  }
  return sum;
}

/**
 * 评估单颗 0~14 级胚子针对核心属性的强化潜力，严禁对缺 `randomAttrRolls` 胚子猜手数。
 * 「手」严格仅计 0~5 次强化命中，不将初始副属性算作强化手数。
 * @param item 胚子条目。
 * @param keys 核心关注副属性键名。
 * @param baselineTotal 当前短板位已有的综合有效事件基准（有效腿数 + 强化手数）。
 * @returns 推荐条目或 null（无超越潜力）。
 */
export function evaluateEmbryoPotential(
  item: AnalyzableSoul,
  keys: readonly string[],
  baselineTotal: number,
): EmbryoRecommendation | null {
  const info = item.rollInfo;
  if (!info || info.remainingUpgrades <= 0) return null;
  let validLegs = 0;
  let currentHits = 0;
  let currentFocusValue = 0;
  for (const key of keys) {
    if (Object.hasOwn(info.counts, key)) {
      validLegs += 1;
      currentHits += info.counts[key];
      currentFocusValue += item.subValues[key] ?? 0;
    }
  }
  const openSlotsLeft = Math.max(0, 4 - Object.keys(item.subValues).length);
  if (validLegs === 0 && openSlotsLeft <= 0) return null;
  const fillSteps = Math.min(openSlotsLeft, info.remainingUpgrades);
  const missingCore = Math.max(0, keys.length - validLegs);
  const addedCoreLegs = Math.min(fillSteps, missingCore);
  if (validLegs + addedCoreLegs === 0) return null;
  const boostSteps = info.remainingUpgrades - fillSteps;
  const maxReachableHits = Math.min(5, currentHits + boostSteps);
  const maxTotalEffective = validLegs + addedCoreLegs + maxReachableHits;
  if (maxTotalEffective < Math.max(4, baselineTotal + 1)) return null;
  let legsBonus = 0;
  if (info.initialLegs === 4) legsBonus = 18;
  else if (info.initialLegs === 3) legsBonus = 6;
  const priorityScore =
    legsBonus +
    (validLegs + currentHits) * 16 +
    maxTotalEffective * 10 +
    focusValueScore(item.subValues, keys) * 3 -
    item.level * 0.4;
  const reason = formatEmbryoReason(
    info.initialLegs,
    item.level,
    validLegs,
    currentHits,
    info.remainingUpgrades,
    maxReachableHits,
  );
  return {
    soul: item.soul,
    uid: item.uid,
    suitId: item.suitId,
    suitName: item.suitName,
    position: item.position,
    level: item.level,
    mainAttr: item.mainAttr,
    mainAttrLabel: formatMainAttrLabel(item.soul.baseAttrs),
    innateAttrLabel: formatInnateAttrLabel(item.innateAttr),
    initialLegs: info.initialLegs,
    validLegs,
    currentHits,
    remainingUpgrades: info.remainingUpgrades,
    maxReachableHits,
    currentFocusValue,
    priorityScore,
    reason,
  };
}
