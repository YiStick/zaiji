/** @file 「一键提升筛选 · 速度」赛道纯模型扫描器：筛选冲头双速、冲命中/抵抗尾与未歪冲速胚子。 */
import type { AnalyzableSoul, SoulBuckets } from './soul-buckets';
import type { SpeedAnalysisReport, SpeedSetResult } from './speed-types';
import type { EmbryoRecommendation, GlobalUpgradeFilterItem } from './upgrade-advisor-types';
import {
  countMissedBoosts,
  formatEmbryoReason,
  formatInnateAttrLabel,
  formatMainAttrLabel,
} from './upgrade-embryo-score';

/** 速度、命中、抵抗属性键常量。 */
const SPD = 'speedAdditionVal';
const HIT = 'debuffEnhance';
const RES = 'debuffResist';

/** 速度赛道关注的核心副属性键列表。 */
const SPEED_ONLY_KEYS = [SPD] as const;

/** 单条一速目标对冲速胚子的命中信息。 */
interface SpeedTargetMatch {
  readonly targetId: string;
  readonly targetLabel: string;
  readonly gapValue: number | null;
}

/** 判定单颗含副速胚子的头尾定位与是否属于已强化全中速未歪的半成品。 */
function classifySpeedTag(
  position: number,
  mainAttr: string | null,
  initialLegs: 2 | 3 | 4,
  spdHits: number,
  isPureSemi: boolean,
): { tag: string; isHead: boolean; isTail: boolean } {
  const isHead = position === 2 && mainAttr === SPD;
  const isHitTail = position === 4 && mainAttr === HIT;
  const isResTail = position === 4 && mainAttr === RES;
  if (isHead) {
    return {
      tag: isPureSemi ? '冲头双速 · 全中速未歪' : '冲头双速',
      isHead: true,
      isTail: false,
    };
  }
  if (isHitTail) {
    return {
      tag: isPureSemi ? '冲命中尾 · 全中速未歪' : '冲命中尾',
      isHead: false,
      isTail: true,
    };
  }
  if (isResTail) {
    return {
      tag: isPureSemi ? '冲抵抗尾 · 全中速未歪' : '冲抵抗尾',
      isHead: false,
      isTail: true,
    };
  }
  if (isPureSemi) {
    return { tag: `全中速半成品（+${spdHits}手未歪）`, isHead: false, isTail: false };
  }
  return {
    tag: initialLegs === 4 ? '4腿冲速胚' : '3腿冲速胚',
    isHead: false,
    isTail: false,
  };
}

/** 判定某颗速度胚子是否能助力指定一速方案的短板槽位或头尾位置。 */
function matchesSpeedSetBottleneck(item: AnalyzableSoul, setItem: SpeedSetResult): boolean {
  if (setItem.status !== 'ready') return false;
  const isHitSlot4 = item.position === 4 && item.mainAttr === HIT;
  const isResSlot4 = item.position === 4 && item.mainAttr === RES;
  if (setItem.id === 'scatter-1') {
    if (item.position === 2 && item.mainAttr === SPD) return true;
    return setItem.weakestSlot === item.position;
  }
  if (setItem.id === 'hit-scatter') return isHitSlot4;
  if (setItem.id === 'resist-scatter') return isResSlot4;
  const setSuitId = setItem.resolvedSuitId ?? setItem.suitId;
  if (!setSuitId || setSuitId !== item.suitId) return false;
  if (setItem.category === 'hit' && item.position === 4 && !isHitSlot4) return false;
  if (setItem.category === 'resist' && item.position === 4 && !isResSlot4) return false;
  if (item.position === 2 && item.mainAttr === SPD) return true;
  if ((setItem.category === 'hit' && isHitSlot4) || (setItem.category === 'resist' && isResSlot4)) {
    return true;
  }
  return setItem.weakestSlot === item.position;
}

/** 收集单颗速度胚子可助力的一速短板目标列表。 */
function collectSpeedImpactedTargets(
  item: AnalyzableSoul,
  speedReport: SpeedAnalysisReport | null,
): SpeedTargetMatch[] {
  if (!speedReport) return [];
  const targets: SpeedTargetMatch[] = [];
  for (const setItem of speedReport.allItems) {
    if (!matchesSpeedSetBottleneck(item, setItem)) continue;
    targets.push({
      targetId: `speed:${setItem.id}`,
      targetLabel: `一速 · ${setItem.label}`,
      gapValue: setItem.gapToNextInteger,
    });
  }
  return targets;
}

/**
 * 扫描全库六星 0~14 级含副速度且尚未歪死的胚子，输出「速度」分栏榜单。
 * 规则：2 号位严格限主速度（冲头双速）；4 号位主命中/抵抗标冲尾；
 * 排序优先级：冲头/冲尾双速 & 已强化全中速未歪半成品 > 初始 4 腿高副速 > 惠及一速瓶颈目标多。
 * @param speedReport 一速板块分析报告（可空）。
 * @param buckets 预分桶后的全仓御魂数据。
 * @param limit 最多返回条数（默认 30）。
 * @returns 按速度强化优先级降序排列的待强胚子清单。
 */
export function scanSpeedUpgradeEmbryos(
  speedReport: SpeedAnalysisReport | null,
  buckets: SoulBuckets,
  limit = 30,
): GlobalUpgradeFilterItem[] {
  const results: GlobalUpgradeFilterItem[] = [];

  for (const item of buckets.embryos) {
    const info = item.rollInfo;
    if (!info || info.remainingUpgrades <= 0) continue;
    if (!Object.hasOwn(info.counts, SPD) || item.speedSub <= 0) continue;
    /** 2 号位严格只收主属性为速度的双速头胚，剔除 2 号主攻/生/防胚子。 */
    if (item.position === 2 && item.mainAttr !== SPD) continue;

    const spdHits = info.counts[SPD] ?? 0;
    const missedBoosts = countMissedBoosts(info.counts, SPEED_ONLY_KEYS);
    const openedLegs = Math.max(0, Object.keys(item.subValues).length - info.initialLegs);
    const openSlotsLeft = Math.max(0, 4 - Object.keys(item.subValues).length);
    const fillSteps = Math.min(openSlotsLeft, info.remainingUpgrades);
    const boostSteps = info.remainingUpgrades - fillSteps;
    const maxReachableHits = Math.min(5, spdHits + boostSteps);

    /** 理论最多可中不足 4 手或已强化歪掉且零中速的胚子视为歪死，直接排除。 */
    if (maxReachableHits < 4) continue;
    if (info.upgradeTotal > 0 && spdHits === 0 && !(openedLegs > 0 && missedBoosts === 0)) {
      continue;
    }

    const isPureSemi = spdHits >= 1 && missedBoosts === 0;
    const { tag, isHead, isTail } = classifySpeedTag(
      item.position,
      item.mainAttr,
      info.initialLegs,
      spdHits,
      isPureSemi,
    );
    const impactedTargets = collectSpeedImpactedTargets(item, speedReport);

    let score = 0;
    if (isHead) score += 420;
    else if (isTail) score += 380;
    if (isPureSemi) score += 360 + spdHits * 85;
    score += info.initialLegs === 4 ? 200 : 60;
    score += item.speedSub * 15;
    score += Math.min(impactedTargets.length, 5) * 18;
    score -= missedBoosts * 90;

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
      initialLegs: info.initialLegs,
      validLegs: 1,
      currentHits: spdHits,
      remainingUpgrades: info.remainingUpgrades,
      maxReachableHits,
      currentFocusValue: item.speedSub,
      priorityScore: score,
      reason: formatEmbryoReason(
        info.initialLegs,
        item.level,
        1,
        spdHits,
        info.remainingUpgrades,
        maxReachableHits,
      ),
    };

    results.push({
      embryo,
      impactedTargets,
      leverageCount: impactedTargets.length,
      leverageScore: score,
      category: 'speed',
      categoryTag: tag,
    });
  }

  return results.sort((left, right) => right.leverageScore - left.leverageScore).slice(0, limit);
}
