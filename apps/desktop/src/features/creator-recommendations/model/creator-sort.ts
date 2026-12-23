/** @file 博主推荐的纯排序与标签主次优先级规则：筛选赛道或场景时主攻优先、兼顾放后。 */
import type {
  CreatorCategory,
  CreatorCategoryFilter,
  CreatorFilterState,
  CreatorProfile,
} from './creator-types';

/** 带原始目录索引的博主条目，用于同级平手时保持默认推荐顺序稳定。 */
export interface IndexedCreator {
  /** 博主档案。 */
  readonly creator: CreatorProfile;
  /** 在源数组中的原始索引。 */
  readonly index: number;
}

/** 明确归属单一主赛道的场景热词映射表（键统一为中文小写）。 */
const SCENE_PRIMARY_CATEGORY: Readonly<Record<string, CreatorCategory>> = {
  超鬼王: 'pve',
  魂王: 'pve',
  御魂整理: 'pve',
  契灵: 'pve',
  大名士: 'pvp',
  道馆: 'guild',
  狭间暗域: 'guild',
};

/**
 * 解析当前筛选条件对应的优先主赛道。
 * @param category 当前选中的一级赛道筛选值。
 * @param normalizedScene 已转为中文小写的场景热词。
 * @returns 应优先排在前面的主赛道标识；无明确赛道偏向时返回 null。
 */
export function resolvePreferredCategory(
  category: CreatorCategoryFilter,
  normalizedScene: string,
): CreatorCategory | null {
  if (category !== 'all') return category;
  if (!normalizedScene) return null;
  return SCENE_PRIMARY_CATEGORY[normalizedScene] ?? null;
}

/**
 * 计算单个博主对当前场景词的标签直接命中等级。
 * @param creator 博主档案。
 * @param normalizedScene 已转为中文小写的场景热词。
 * @returns 0 表示精确命中标签，1 表示标签包含该词，2 表示仅正文或简介提及；无场景词时返回 0。
 */
export function getSceneTagRank(creator: CreatorProfile, normalizedScene: string): number {
  if (!normalizedScene) return 0;
  /** hasPartial 记录是否存在包含该词的复合标签，避免提前丢失精确匹配。 */
  let hasPartial = false;
  for (const tag of creator.tags) {
    const normalizedTag = tag.toLocaleLowerCase('zh-CN');
    if (normalizedTag === normalizedScene) return 0;
    if (normalizedTag.includes(normalizedScene)) hasPartial = true;
  }
  return hasPartial ? 1 : 2;
}

/**
 * 计算单个博主相对优先主赛道的主次层级。
 * @param creator 博主档案。
 * @param preferredCategory 当前筛选对应的优先主赛道；为 null 时不区分主次。
 * @returns 0 表示主攻该赛道，1 表示兼顾或跨赛道兼容；无优先赛道时统一返回 0。
 */
function getPrimaryCategoryRank(
  creator: CreatorProfile,
  preferredCategory: CreatorCategory | null,
): number {
  if (!preferredCategory) return 0;
  return creator.primaryCategory === preferredCategory ? 0 : 1;
}

/**
 * 按当前筛选与排序模式对候选列表原地排序，保证主攻优先且同级保留原始默认顺序。
 * @param indexed 待排序的带原始索引博主列表。
 * @param filters 当前筛选与排序条件。
 * @param normalizedScene 已转为中文小写的场景热词。
 * @param favoriteIds 已收藏博主 ID 集合。
 * @param countVerified 统计单博主已核实主页直链数的函数。
 * @returns 无返回值（原地完成排序）。
 */
export function sortFilteredCreators(
  indexed: IndexedCreator[],
  filters: CreatorFilterState,
  normalizedScene: string,
  favoriteIds: ReadonlySet<string>,
  countVerified: (creator: CreatorProfile) => number,
): void {
  /** preferredCategory 用于将主攻目标赛道的博主排在兼顾博主之前。 */
  const preferredCategory = resolvePreferredCategory(filters.category, normalizedScene);
  const hasScene = normalizedScene.length > 0;

  /**
   * 比较两条记录在赛道主攻、场景标签命中与原始目录顺序上的先后。
   * @param left 左侧带索引条目。
   * @param right 右侧带索引条目。
   * @returns 负数表示左侧靠前，正数表示右侧靠前。
   */
  const compareRelevance = (left: IndexedCreator, right: IndexedCreator): number => {
    const primaryDiff =
      getPrimaryCategoryRank(left.creator, preferredCategory) -
      getPrimaryCategoryRank(right.creator, preferredCategory);
    if (primaryDiff !== 0) return primaryDiff;
    if (hasScene) {
      const tagDiff =
        getSceneTagRank(left.creator, normalizedScene) -
        getSceneTagRank(right.creator, normalizedScene);
      if (tagDiff !== 0) return tagDiff;
    }
    return left.index - right.index;
  };

  if (filters.sort === 'verified-links') {
    indexed.sort((left, right) => {
      const diff = countVerified(right.creator) - countVerified(left.creator);
      return diff !== 0 ? diff : compareRelevance(left, right);
    });
    return;
  }
  if (filters.sort === 'favorites-first') {
    indexed.sort((left, right) => {
      const leftFav = favoriteIds.has(left.creator.id) ? 1 : 0;
      const rightFav = favoriteIds.has(right.creator.id) ? 1 : 0;
      const diff = rightFav - leftFav;
      return diff !== 0 ? diff : compareRelevance(left, right);
    });
    return;
  }
  if (preferredCategory !== null || hasScene) {
    indexed.sort(compareRelevance);
  }
}
