/** @file 「一键提升筛选 · 满属性多有效胚子」全库扫描器：严筛 4 腿 ≥3 有效且未歪的极品胚子。 */
import type { AnalyzableSoul, SoulBuckets } from './soul-buckets';
import type { EmbryoRecommendation, GlobalUpgradeFilterItem } from './upgrade-advisor-types';
import {
  countMissedBoosts,
  focusValueScore,
  formatEmbryoReason,
  formatInnateAttrLabel,
  formatMainAttrLabel,
  matchesEmbryoAttrConstraints,
} from './upgrade-embryo-score';
import {
  MULTI_VALID_ARCHETYPES,
  multiValidSuitBonus,
  type MultiValidArchetype,
} from './upgrade-multi-valid-rules';

/** 评估单颗满 4 腿胚子在某个流派下是否合格并计算综合排序分。 */
function matchArchetype(
  item: AnalyzableSoul,
  archetype: MultiValidArchetype,
): GlobalUpgradeFilterItem | null {
  const info = item.rollInfo;
  if (!info || info.initialLegs !== 4 || info.remainingUpgrades <= 0) return null;
  const innateKey = item.innateAttr ? item.innateAttr.key : null;
  if (
    !matchesEmbryoAttrConstraints(
      item.position,
      item.mainAttr,
      item.isBoss,
      innateKey,
      archetype.constraints,
    )
  ) {
    return null;
  }

  const matchedKeys = archetype.validKeys.filter((key) => Object.hasOwn(info.counts, key));
  if (matchedKeys.length < 3) return null;
  const matchedSet = new Set(matchedKeys);
  if (!archetype.requiredKeys.every((key) => matchedSet.has(key))) return null;

  /** 已强化手数必须 100% 命中该流派有效属性，歪 1 手废属性即剔除。 */
  const missedBoosts = countMissedBoosts(info.counts, matchedKeys);
  if (missedBoosts > 0) return null;

  const validHits = matchedKeys.reduce((sum, key) => sum + (info.counts[key] ?? 0), 0);
  const maxReachableHits = Math.min(5, validHits + info.remainingUpgrades);
  const validLegs = matchedKeys.length;
  const label = archetype.buildLabel(matchedSet);
  const categoryTag = `满4腿·${validLegs}有效（${label}）`;

  const score =
    (validLegs === 4 ? 1000 : 500) +
    validHits * 65 +
    multiValidSuitBonus(item.suitId) +
    focusValueScore(item.subValues, matchedKeys) * 4;

  const embryo: EmbryoRecommendation = {
    soul: item.soul,
    uid: item.uid,
    suitId: item.suitId,
    suitName: item.suitName,
    position: item.position,
    level: item.level,
    mainAttr: item.mainAttr,
    mainAttrLabel: formatMainAttrLabel(item.soul.baseAttrs),
    innateAttrLabel: formatInnateAttrLabel(item.innateAttr),
    initialLegs: 4,
    validLegs,
    currentHits: validHits,
    remainingUpgrades: info.remainingUpgrades,
    maxReachableHits,
    currentFocusValue: matchedKeys.reduce((sum, key) => sum + (item.subValues[key] ?? 0), 0),
    priorityScore: score,
    reason: formatEmbryoReason(
      4,
      item.level,
      validLegs,
      validHits,
      info.remainingUpgrades,
      maxReachableHits,
    ),
  };

  return {
    embryo,
    impactedTargets: [
      {
        targetId: `archetype:${archetype.id}`,
        targetLabel: archetype.usageHint,
        gapValue: null,
      },
    ],
    leverageCount: 0,
    leverageScore: score,
    category: 'multiValid',
    categoryTag,
  };
}

/**
 * 扫描全库六星 0~14 级满 4 条初始副属性、主属性与首领固有对口、≥3 条同流派有效副属性且零歪废属性的胚子。
 * 排序优先级：4 有效 > 3 有效 > 半成品已中多手未歪 > 核心主流套装优先。
 * @param buckets 预分桶后的全仓御魂数据。
 * @param limit 最多返回条数（默认 30）。
 * @returns 满属性多有效极品胚子清单。
 */
export function scanMultiValidEmbryos(buckets: SoulBuckets, limit = 30): GlobalUpgradeFilterItem[] {
  const bestByUid = new Map<string, GlobalUpgradeFilterItem>();

  for (const item of buckets.embryos) {
    if (!item.rollInfo || item.rollInfo.initialLegs !== 4 || item.rollInfo.remainingUpgrades <= 0) {
      continue;
    }
    let best: GlobalUpgradeFilterItem | null = null;
    for (const archetype of MULTI_VALID_ARCHETYPES) {
      const candidate = matchArchetype(item, archetype);
      if (candidate && (!best || candidate.leverageScore > best.leverageScore)) {
        best = candidate;
      }
    }
    if (best) bestByUid.set(item.uid, best);
  }

  return [...bestByUid.values()]
    .sort((left, right) => right.leverageScore - left.leverageScore)
    .slice(0, limit);
}
