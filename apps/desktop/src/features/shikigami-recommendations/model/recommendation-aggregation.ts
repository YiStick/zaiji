/**
 * @file 将离线阵容目录聚合为基础式神推荐条目，并关联图鉴元数据与技能养成配置。
 */
import collaborations from '../../../shared/catalog/data/collaborations.json';
import { shikigamiCatalog } from '../../../shared/catalog/shikigami-catalog';
import type { CharacterCatalogEntry } from '../../../shared/types/character-types';
import type { LineupRecommendation } from '../../lineup-recommendations/catalog';
import { SHIKIGAMI_CATEGORIES, SHIKIGAMI_CATEGORY_TITLE_MAP } from '../data/categories';
import { getLineupMemberRequirement } from '../data/lineup-member-requirements';
import { resolveShikigamiSkillProfile } from '../data/skill-profiles';
import { BLACK_EGG_PRIORITY_LABELS, SHIKIGAMI_TIER_META } from './recommendation-constants';
import {
  compareTierReleaseDesc,
  computePriorityScore,
  countAnnotatedLineups,
  normalizeRarity,
  parseLineupHeroPresence,
  resolveTier,
} from './recommendation-parser';
import type { AnnotatedLineupCounts } from './recommendation-parser';
import type {
  ShikigamiCategoryId,
  ShikigamiCategoryStat,
  ShikigamiLineupReference,
  ShikigamiRarity,
  ShikigamiRecommendationItem,
} from './recommendation-types';

/** 图鉴按规范中文名建立的查找索引，模块加载时构建一次。 */
const catalogByName = new Map<
  string,
  { readonly heroId: string; readonly entry: CharacterCatalogEntry }
>();
for (const [heroId, entry] of Object.entries(shikigamiCatalog)) {
  if (entry.name) catalogByName.set(entry.name, { heroId, entry });
}

/** 副本分类展示顺序映射，用于对单式神关联阵容稳定排序。 */
const categoryOrder = new Map<ShikigamiCategoryId, number>(
  SHIKIGAMI_CATEGORIES.map((category, index) => [category.id, index]),
);

/** 单个式神在遍历阵容期间累加的中间统计桶。 */
interface ShikigamiAccumulator {
  /** 图鉴编号、规范名称、头像、稀有度、联动标记与上线日期。 */
  readonly heroId: string;
  readonly name: string;
  readonly avatar: string | null;
  readonly rarity: ShikigamiRarity;
  readonly isCollaboration: boolean;
  readonly releaseDate: string | null;
  /** 固定必选位出场数、纯备选出场数与双号上场阵容数。 */
  coreAppearanceCount: number;
  alternativeOnlyCount: number;
  multiCopyLineupCount: number;
  /** 分场景出场计数与关联阵容明细。 */
  readonly categoryCounts: Map<ShikigamiCategoryId, number>;
  readonly lineups: ShikigamiLineupReference[];
}

/**
 * 将单个式神的累加统计桶收口为对外展示的推荐条目。
 * @param bucket 统计桶。
 * @param counts 阵容统计基数。
 * @returns 不含账号状态的式神推荐条目。
 */
function finalizeBucket(
  bucket: ShikigamiAccumulator,
  counts: AnnotatedLineupCounts,
): ShikigamiRecommendationItem {
  const appearanceCount = bucket.lineups.length;
  const categoryStats: ShikigamiCategoryStat[] = [...bucket.categoryCounts.entries()]
    .map(([categoryId, count]) => {
      const categoryTotal = counts.categoryTotals.get(categoryId) ?? 0;
      return {
        categoryId,
        categoryTitle: SHIKIGAMI_CATEGORY_TITLE_MAP[categoryId],
        count,
        categoryTotal,
        rate: categoryTotal > 0 ? count / categoryTotal : 0,
      };
    })
    .sort(
      (left, right) =>
        right.count - left.count ||
        (categoryOrder.get(left.categoryId) ?? 99) - (categoryOrder.get(right.categoryId) ?? 99),
    );
  const tier = resolveTier(appearanceCount, categoryStats.length);
  const tierMeta = SHIKIGAMI_TIER_META[tier];
  const profile = resolveShikigamiSkillProfile(bucket.heroId, bucket.rarity);
  const lineups = bucket.lineups
    .slice()
    .sort(
      (left, right) =>
        (categoryOrder.get(left.categoryId) ?? 99) - (categoryOrder.get(right.categoryId) ?? 99) ||
        left.difficulty - right.difficulty ||
        left.title.localeCompare(right.title, 'zh-CN'),
    );
  return {
    heroId: bucket.heroId,
    name: bucket.name,
    avatar: bucket.avatar,
    rarity: profile.rarity,
    isCollaboration: bucket.isCollaboration,
    releaseDate: bucket.releaseDate,
    appearanceCount,
    coreAppearanceCount: bucket.coreAppearanceCount,
    alternativeOnlyCount: bucket.alternativeOnlyCount,
    usageRate: counts.analyzedLineupCount > 0 ? appearanceCount / counts.analyzedLineupCount : 0,
    categoryCount: categoryStats.length,
    categoryStats,
    multiCopyLineupCount: bucket.multiCopyLineupCount,
    tier,
    tierLabel: tierMeta.label,
    tierSummary: tierMeta.description,
    priorityScore: computePriorityScore(
      appearanceCount,
      bucket.coreAppearanceCount,
      categoryStats.length,
      profile.skillRecommendation.estimatedBlackEggsMin,
    ),
    blackEggPriority: profile.blackEggPriority,
    blackEggLabel: BLACK_EGG_PRIORITY_LABELS[profile.blackEggPriority],
    roleTags: profile.roleTags,
    skillRecommendation: profile.skillRecommendation,
    lineups,
    ownership: null,
  };
}

/**
 * 聚合离线阵容目录并生成不含账号状态的基础式神推荐列表。
 * @param lineups 推荐阵容集合。
 * @returns 按综合推荐分值降序排列的式神推荐列表。
 */
export function buildBaseRecommendations(
  lineups: readonly LineupRecommendation[],
): readonly ShikigamiRecommendationItem[] {
  const counts = countAnnotatedLineups(lineups);
  const buckets = new Map<string, ShikigamiAccumulator>();
  for (const lineup of lineups) {
    if (!lineup.composition.trim()) continue;
    const categoryTitle = SHIKIGAMI_CATEGORY_TITLE_MAP[lineup.categoryId];
    for (const [canonical, presence] of parseLineupHeroPresence(lineup.composition).entries()) {
      const matched = catalogByName.get(canonical);
      const heroId = matched?.heroId ?? `name:${canonical}`;
      let bucket = buckets.get(heroId);
      if (!bucket) {
        bucket = {
          heroId,
          name: matched?.entry.name ?? canonical,
          avatar: matched?.entry.avatar ?? null,
          rarity: normalizeRarity(matched?.entry.rarity),
          isCollaboration: Object.hasOwn(collaborations, heroId),
          releaseDate: matched?.entry.releaseDate ?? null,
          coreAppearanceCount: 0,
          alternativeOnlyCount: 0,
          multiCopyLineupCount: 0,
          categoryCounts: new Map(),
          lineups: [],
        };
        buckets.set(heroId, bucket);
      }
      const isAlt = presence.directSlots === 0;
      if (isAlt) bucket.alternativeOnlyCount += 1;
      else bucket.coreAppearanceCount += 1;
      if (presence.directSlots >= 2) bucket.multiCopyLineupCount += 1;
      bucket.categoryCounts.set(
        lineup.categoryId,
        (bucket.categoryCounts.get(lineup.categoryId) ?? 0) + 1,
      );
      const req = getLineupMemberRequirement(lineup.id, bucket.name);
      bucket.lineups.push({
        lineupId: lineup.id,
        title: lineup.title,
        categoryId: lineup.categoryId,
        categoryTitle,
        difficulty: lineup.difficulty,
        schemeCode: lineup.schemeCode,
        composition: lineup.composition,
        notes: lineup.notes,
        memberAction: req.action,
        memberSkills: req.skills,
        isAlternative: isAlt,
        copyCountInLineup: Math.max(1, presence.directSlots),
      });
    }
  }
  return [...buckets.values()]
    .map((bucket) => finalizeBucket(bucket, counts))
    .sort(compareTierReleaseDesc);
}

export { countAnnotatedLineups };
