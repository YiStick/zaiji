/** @file 「去提升」单套短板号位归因、0~14 级高潜胚子扫描与跨板块「一键提升筛选」聚合器。 */
import type { AnalyzableSoul, SoulBuckets } from './soul-buckets';
import { getSoulDropHint } from './soul-drop-hints';
import type {
  AllowedMainAttrsBySlot,
  EmbryoAttrConstraints,
  EmbryoRecommendation,
  GlobalUpgradeBuckets,
  GlobalUpgradeCategory,
  GlobalUpgradeFilterItem,
  SlotAttribution,
  UpgradeAdvice,
  UpgradeDiagnoseInput,
  UpgradeTargetMode,
} from './upgrade-advisor-types';
import {
  effectiveStatsOf,
  evaluateEmbryoPotential,
  focusValueScore,
  matchesEmbryoAttrConstraints,
  resolveUpgradeConstraints,
} from './upgrade-embryo-score';

export type {
  AllowedMainAttrsBySlot,
  EmbryoAttrConstraints,
  EmbryoRecommendation,
  GlobalUpgradeBuckets,
  GlobalUpgradeCategory,
  GlobalUpgradeFilterItem,
  SlotAttribution,
  UpgradeAdvice,
  UpgradeDiagnoseInput,
  UpgradeTargetMode,
};

/**
 * 对单套 6 件配装执行「去提升」瓶颈诊断：定位最弱 1~2 号位、检索 0~14 级高潜胚子并附刷本指引。
 * @param input 目标配装与核心属性定义。
 * @param buckets 预分桶后的全仓数据。
 * @param maxEmbryos 最多返回的推荐胚子数量（默认 12）。
 * @returns 单套提升诊断建议。
 */
export function diagnoseLoadoutUpgrade(
  input: UpgradeDiagnoseInput,
  buckets: SoulBuckets,
  maxEmbryos = 12,
): UpgradeAdvice {
  const byUid = buckets.maxByUid;
  const rawSlots = input.pieces
    .map((piece) => {
      const uid = piece.uid != null ? String(piece.uid) : '';
      const matched = byUid.get(uid);
      return {
        position: matched?.position ?? 0,
        suitId: matched?.suitId ?? String(piece.suitId ?? ''),
        suitName: matched?.suitName ?? piece.name ?? '未知御魂',
        stats: effectiveStatsOf(piece, input.focusKeys, matched ? matched.rollInfo : undefined),
        score: focusValueScore(matched ? matched.subValues : piece.randomAttrs, input.focusKeys),
      };
    })
    .filter((entry) => entry.position >= 1 && entry.position <= 6)
    .sort((left, right) => left.position - right.position);

  const rankedWeak = [...rawSlots].sort((left, right) => {
    const leftVal = left.stats?.totalEvents ?? left.score;
    const rightVal = right.stats?.totalEvents ?? right.score;
    if (leftVal !== rightVal) return leftVal - rightVal;
    return left.score - right.score;
  });
  const weakestSet = new Set(rankedWeak.slice(0, 2).map((item) => item.position));
  const weakestSlots = [...weakestSet].sort((left, right) => left - right);

  const slotAttributions: SlotAttribution[] = rawSlots.map((entry) => {
    const isWeakest = weakestSet.has(entry.position);
    const rollText =
      entry.stats !== null
        ? `${entry.stats.validLegs} 有效腿 + 强化 ${entry.stats.upgradeHits} 手`
        : '缺强化记录';
    const reason = isWeakest
      ? `${entry.position}号位${entry.suitName}（${rollText}），属于当前最拖后腿槽位`
      : `${entry.position}号位${entry.suitName}（${rollText}）`;
    return {
      position: entry.position,
      suitId: entry.suitId,
      suitName: entry.suitName,
      currentValidLegs: entry.stats?.validLegs ?? null,
      currentUpgradeHits: entry.stats?.upgradeHits ?? null,
      currentFocusScore: entry.score,
      isWeakest,
      reason,
    };
  });

  const targetSuitIds = new Set<string>(input.preferredSuitIds ?? []);
  for (const entry of rawSlots) {
    if (weakestSet.has(entry.position) && entry.suitId) targetSuitIds.add(entry.suitId);
  }
  const scanSlots = weakestSlots.length > 0 ? weakestSlots : [1, 2, 3, 4, 5, 6];
  const baselineBySlot = new Map<number, number>();
  for (const entry of rawSlots) {
    baselineBySlot.set(entry.position, entry.stats?.totalEvents ?? Math.floor(entry.score));
  }

  const candidatePool: AnalyzableSoul[] = [];
  if (targetSuitIds.size > 0) {
    for (const suitId of targetSuitIds) {
      const suitSlots = buckets.embryoBySuitSlot.get(suitId);
      if (!suitSlots) continue;
      for (const pos of scanSlots) candidatePool.push(...suitSlots[pos - 1]);
    }
  } else {
    for (const item of buckets.embryos) {
      if (scanSlots.includes(item.position)) candidatePool.push(item);
    }
  }

  const constraints = resolveUpgradeConstraints(input);
  const embryos: EmbryoRecommendation[] = [];
  for (const embryo of candidatePool) {
    const innateKey = embryo.innateAttr ? embryo.innateAttr.key : null;
    if (
      !matchesEmbryoAttrConstraints(
        embryo.position,
        embryo.mainAttr,
        embryo.isBoss,
        innateKey,
        constraints,
        input.preferredMainAttrs,
      )
    ) {
      continue;
    }
    const baseline = baselineBySlot.get(embryo.position) ?? 3;
    const evaluated = evaluateEmbryoPotential(embryo, input.focusKeys, baseline);
    if (evaluated) embryos.push(evaluated);
  }
  embryos.sort((left, right) => right.priorityScore - left.priorityScore);
  const topEmbryos = embryos.slice(0, maxEmbryos);

  const dropHints = [...targetSuitIds].map((suitId) => getSoulDropHint(suitId));
  const slotText = weakestSlots.length > 0 ? `${weakestSlots.join('、')}号位` : '待补齐号位';
  const summary =
    topEmbryos.length > 0
      ? `主要卡点在 ${slotText}，仓库发现 ${embryos.length} 颗主属性对口的 0~14 级高潜胚子。`
      : `主要卡点在 ${slotText}，仓库暂无主属性对口的 0~14 级高潜胚子（建议刷本或金蛇皮）。`;

  return {
    targetId: input.targetId,
    targetLabel: input.targetLabel,
    slotAttributions,
    weakestSlots,
    embryos: topEmbryos,
    dropHints,
    summary,
  };
}
