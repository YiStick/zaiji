/**
 * @file 结合预处理后的账号索引评估推荐式神的持有状态、代表实例与星级技能缺口。
 */
import { OWNERSHIP_READINESS_LABELS } from './recommendation-constants';
import type { AccountHeroIndex } from './recommendation-skill-order';
import { extractOrderedSkillLevels, parsePositiveInt } from './recommendation-skill-order';
import type {
  OwnershipReadiness,
  ShikigamiOwnedInstance,
  ShikigamiOwnershipStatus,
  ShikigamiSkillRecommendation,
} from './recommendation-types';

/** 状态优先级权重，用于在多只同式神中优先选出已达标或最接近达标的代表实例。 */
const STATUS_RANK: Readonly<Record<Exclude<OwnershipReadiness, 'unowned'>, number>> = {
  ready: 3,
  usable: 2,
  'needs-upgrade': 1,
};

/** 单只实例与目标门槛比对后的评估结果。 */
interface InstanceEvaluation {
  /** 达标状态、星级缺口、可用门槛技能缺口、满配技能缺口与总技能等级和。 */
  readonly status: Exclude<OwnershipReadiness, 'unowned'>;
  readonly starGap: number | null;
  readonly minSkillGap: number | null;
  readonly targetSkillGap: number | null;
  readonly skillSum: number;
}

/**
 * 计算实际技能等级与目标技能模板之间的总差值。
 * @param owned 账号实例的有序技能等级，缺失时返回 null。
 * @param required 目标技能各槽位要求，null 表示不限。
 * @returns 还需提升的技能总级数，或 null。
 */
function computeSkillGap(
  owned: readonly number[] | null,
  required: readonly (number | null)[],
): number | null {
  if (!owned || owned.length === 0) return null;
  /** gap 累加每个有明确等级要求的槽位差值。 */
  let gap = 0;
  for (let index = 0; index < required.length; index++) {
    const target = required[index];
    if (target === null) continue;
    const current = owned[index] ?? 1;
    if (current < target) gap += target - current;
  }
  return gap;
}

/**
 * 计算单只实例的练度状态与评分，用于选出最优代表实例。
 * @param instance 单只实例摘要。
 * @param skillRec 该式神的推荐技能与星级门槛。
 * @returns 达标状态、星级缺口与技能缺口。
 */
function evaluateInstance(
  instance: ShikigamiOwnedInstance,
  skillRec: ShikigamiSkillRecommendation,
): InstanceEvaluation {
  /** starGap、minSkillGap、targetSkillGap 在对应数据缺失时均保持 null。 */
  const starGap =
    instance.star === null ? null : Math.max(0, skillRec.recommendedStar - instance.star);
  const minSkillGap = computeSkillGap(instance.skillLevels, skillRec.minimumLevels);
  const targetSkillGap = computeSkillGap(instance.skillLevels, skillRec.targetLevels);
  const skillSum = instance.skillLevels
    ? instance.skillLevels.reduce((total, value) => total + value, 0)
    : -1;
  const usableStarFloor = Math.max(4, skillRec.recommendedStar - 1);
  let status: Exclude<OwnershipReadiness, 'unowned'> = 'needs-upgrade';
  if (starGap === 0 && targetSkillGap === 0) {
    status = 'ready';
  } else if (minSkillGap === 0 && instance.star !== null && instance.star >= usableStarFloor) {
    status = 'usable';
  }
  return { status, starGap, minSkillGap, targetSkillGap, skillSum };
}

/**
 * 生成面向玩家展示的练度差距一句话说明。
 * @param status 达标状态。
 * @param everCollected 历史图鉴收录状态。
 * @param best 代表实例。
 * @param skillRec 技能推荐门槛。
 * @param metrics 代表实例的缺口指标；未持有时为 null。
 * @returns 清晰的中文缺口提示文案。
 */
function buildGapSummary(
  status: OwnershipReadiness,
  everCollected: boolean | null,
  best: ShikigamiOwnedInstance | null,
  skillRec: ShikigamiSkillRecommendation,
  metrics: InstanceEvaluation | null,
): string {
  if (status === 'unowned') {
    return everCollected
      ? '历史图鉴曾收录，当前账号未持有；可按需补回或使用下位替代。'
      : '当前账号未持有，建议优先攒碎片或暂用同类下位替代。';
  }
  if (status === 'ready') {
    return `已达推荐练度（${best?.star}星 · 技能 ${best?.skillText}）。`;
  }
  /** parts 汇总所有可核验的具体星级与技能缺口。 */
  const parts: string[] = [];
  if (!metrics || metrics.starGap === null) parts.push('星级未读取');
  else if (metrics.starGap > 0)
    parts.push(`差 ${metrics.starGap} 星升至 ${skillRec.recommendedStar} 星`);
  if (!metrics || metrics.minSkillGap === null || metrics.targetSkillGap === null) {
    parts.push('技能等级未读取');
  } else if (status === 'usable' && metrics.targetSkillGap > 0) {
    parts.push(`距推荐 ${skillRec.targetPattern} 还差 ${metrics.targetSkillGap} 级技能`);
  } else if (metrics.minSkillGap > 0) {
    parts.push(`距可用门槛 ${skillRec.minimumPattern} 还差 ${metrics.minSkillGap} 级技能`);
  } else if (metrics.targetSkillGap > 0) {
    parts.push(`距推荐 ${skillRec.targetPattern} 还差 ${metrics.targetSkillGap} 级技能`);
  }
  const prefix = status === 'usable' ? '已达可用门槛，' : '练度待提升：';
  return `${prefix}${parts.join('，')}。`;
}

/**
 * 计算单个推荐式神在当前账号快照下的持有状态与养成缺口。
 * @param heroId 图鉴式神编号。
 * @param skillRec 该式神的推荐技能门槛。
 * @param accountIndex 预处理后的账号索引；未读取账号时为 null。
 * @returns 账号练度对比结果，未关联账号时返回 null。
 */
export function evaluateShikigamiOwnership(
  heroId: string,
  skillRec: ShikigamiSkillRecommendation,
  accountIndex: AccountHeroIndex | null,
): ShikigamiOwnershipStatus | null {
  if (!accountIndex) return null;
  /** everCollected 保留旧快照缺失时的 null 状态，不从当前持有反推历史收录。 */
  const everCollected = accountIndex.collectedIds ? accountIndex.collectedIds.has(heroId) : null;
  const rawInstances = accountIndex.heroesById.get(heroId) ?? [];
  if (rawInstances.length === 0) {
    return {
      status: 'unowned',
      statusLabel: OWNERSHIP_READINESS_LABELS.unowned,
      ownedCount: 0,
      everCollected,
      bestStar: null,
      bestLevel: null,
      bestSkillLevels: null,
      bestSkillText: null,
      starGap: skillRec.recommendedStar,
      minSkillGap: null,
      targetSkillGap: null,
      gapSummary: buildGapSummary('unowned', everCollected, null, skillRec, null),
      instances: [],
    };
  }
  /** evaluated 为每只实例附带达标评分后按最优练度降序排列。 */
  const evaluated = rawInstances
    .map((record) => {
      const skillLevels = extractOrderedSkillLevels(record, heroId);
      const instance: ShikigamiOwnedInstance = {
        heroUid: record.heroUid ?? null,
        star: parsePositiveInt(record.star),
        level: parsePositiveInt(record.level),
        skillLevels,
        skillText: skillLevels ? skillLevels.join('/') : null,
      };
      return { instance, metrics: evaluateInstance(instance, skillRec) };
    })
    .sort(
      (left, right) =>
        STATUS_RANK[right.metrics.status] - STATUS_RANK[left.metrics.status] ||
        (left.metrics.targetSkillGap ?? 999) - (right.metrics.targetSkillGap ?? 999) ||
        (right.instance.star ?? -1) - (left.instance.star ?? -1) ||
        right.metrics.skillSum - left.metrics.skillSum ||
        (right.instance.level ?? -1) - (left.instance.level ?? -1),
    );
  const top = evaluated[0];
  return {
    status: top.metrics.status,
    statusLabel: OWNERSHIP_READINESS_LABELS[top.metrics.status],
    ownedCount: evaluated.length,
    everCollected,
    bestStar: top.instance.star,
    bestLevel: top.instance.level,
    bestSkillLevels: top.instance.skillLevels,
    bestSkillText: top.instance.skillText,
    starGap: top.metrics.starGap,
    minSkillGap: top.metrics.minSkillGap,
    targetSkillGap: top.metrics.targetSkillGap,
    gapSummary: buildGapSummary(
      top.metrics.status,
      everCollected,
      top.instance,
      skillRec,
      top.metrics,
    ),
    instances: evaluated.map((entry) => entry.instance),
  };
}
