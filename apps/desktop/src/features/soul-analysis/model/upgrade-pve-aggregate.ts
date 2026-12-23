/** @file 「一键提升筛选 · PVE」赛道聚合引擎：综合有效腿数、可中手数、未歪度与惠及目标排序。 */
import type { SoulBuckets } from './soul-buckets';
import { diagnoseLoadoutUpgrade } from './upgrade-advisor';
import type {
  EmbryoRecommendation,
  GlobalUpgradeFilterItem,
  UpgradeDiagnoseInput,
} from './upgrade-advisor-types';
import { countMissedBoosts } from './upgrade-embryo-score';

/**
 * 综合「初始腿数 + 有效腿数 + 最多可中手数 + 强化未歪度 + 递减惠及目标加权」核算 PVE 胚子排序分。
 * 避免 3 腿单有效首领仅凭覆盖多个矩阵格压过 4 腿多有效极品胚子。
 * @param embryo 胚子推荐对象。
 * @param missedBoosts 已强化歪掉的非有效属性手数。
 * @param leverageCount 可惠及的目标总数。
 * @returns 综合排序分。
 */
export function scorePveEmbryo(
  embryo: EmbryoRecommendation,
  missedBoosts: number,
  leverageCount: number,
): number {
  let legsBase = 0;
  if (embryo.initialLegs === 4) legsBase = 120;
  else if (embryo.initialLegs === 3) legsBase = 35;
  const cleanSemiBonus = embryo.currentHits > 0 && missedBoosts === 0 ? 45 : 0;
  const leverageBonus =
    Math.min(leverageCount, 3) * 20 + Math.log2(Math.max(1, leverageCount)) * 18;
  return (
    legsBase +
    embryo.validLegs * 65 +
    embryo.currentHits * 55 +
    embryo.maxReachableHits * 25 +
    cleanSemiBonus -
    missedBoosts * 40 +
    embryo.priorityScore * 0.2 +
    leverageBonus
  );
}

/**
 * 跨多个未达标或未毕业目标聚合 PVE 赛道待强化胚子清单。
 * 按初始有效腿数、最多可中手数、强化未歪度与惠及目标数综合排序。
 * @param requests 多个目标的诊断输入。
 * @param buckets 预分桶数据。
 * @param limit 最多返回条数（默认 30）。
 * @returns 按综合价值降序排列的胚子清单。
 */
export function aggregateGlobalUpgradeEmbryos(
  requests: readonly UpgradeDiagnoseInput[],
  buckets: SoulBuckets,
  limit = 30,
): GlobalUpgradeFilterItem[] {
  const embryoMetaByUid = new Map(buckets.embryos.map((item) => [item.uid, item]));
  const byUid = new Map<
    string,
    {
      embryo: EmbryoRecommendation;
      missedBoosts: number;
      impactedTargets: Array<{
        readonly targetId: string;
        readonly targetLabel: string;
        readonly gapValue: number | null;
      }>;
    }
  >();

  for (const request of requests) {
    const advice = diagnoseLoadoutUpgrade(request, buckets, 20);
    for (const embryo of advice.embryos) {
      const meta = embryoMetaByUid.get(embryo.uid);
      const missed = meta?.rollInfo
        ? countMissedBoosts(meta.rollInfo.counts, request.focusKeys)
        : 0;
      const existing = byUid.get(embryo.uid);
      const targetInfo = {
        targetId: request.targetId,
        targetLabel: request.targetLabel,
        gapValue: request.gapValue ?? null,
      };
      if (existing) {
        if (!existing.impactedTargets.some((item) => item.targetId === request.targetId)) {
          existing.impactedTargets.push(targetInfo);
        }
        const candScore = scorePveEmbryo(embryo, missed, 1);
        const curScore = scorePveEmbryo(existing.embryo, existing.missedBoosts, 1);
        if (candScore > curScore) {
          existing.embryo = embryo;
          existing.missedBoosts = missed;
        }
      } else {
        byUid.set(embryo.uid, { embryo, missedBoosts: missed, impactedTargets: [targetInfo] });
      }
    }
  }

  return [...byUid.values()]
    .map((entry) => {
      const leverageCount = entry.impactedTargets.length;
      const leverageScore = scorePveEmbryo(entry.embryo, entry.missedBoosts, leverageCount);
      const tag =
        entry.embryo.currentHits > 0 && entry.missedBoosts === 0
          ? `未歪半成品（+${entry.embryo.currentHits}手）`
          : `${entry.embryo.initialLegs}腿·${entry.embryo.validLegs}有效`;
      return {
        embryo: entry.embryo,
        impactedTargets: entry.impactedTargets,
        leverageCount,
        leverageScore,
        category: 'pve' as const,
        categoryTag: tag,
      };
    })
    .sort((left, right) => right.leverageScore - left.leverageScore)
    .slice(0, limit);
}
