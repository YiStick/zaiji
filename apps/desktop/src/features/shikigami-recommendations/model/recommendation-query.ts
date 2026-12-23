/**
 * @file 式神推荐列表的纯函数筛选与排序实现，支持关键词、梯队、场景、稀有度及账号状态组合过滤。
 */
import { getHeroSearchAliases } from '../data/hero-aliases';
import { compareTierReleaseDesc } from './recommendation-parser';
import type {
  OwnershipFilter,
  ShikigamiRecommendationFilters,
  ShikigamiRecommendationItem,
  ShikigamiSortKey,
} from './recommendation-types';

/**
 * 判断单个式神条目是否命中用户输入的搜索关键词。
 * @param item 式神推荐条目。
 * @param keyword 已去空白并转小写的搜索关键词。
 * @returns 命中名称、常用简称、定位标签、养成说明、技能模板或关联阵容标题时返回 true。
 */
function matchesQuery(item: ShikigamiRecommendationItem, keyword: string): boolean {
  if (!keyword) return true;
  /** aliases 允许玩家搜索「鬼吞」「SP辉夜」「丑女」等常用简称。 */
  const aliases = getHeroSearchAliases(item.name);
  const searchableParts = [
    item.name,
    item.rarity,
    item.tierLabel,
    item.blackEggLabel,
    item.skillRecommendation.minimumPattern,
    item.skillRecommendation.targetPattern,
    item.skillRecommendation.summary,
    item.skillRecommendation.multiCopyNote ?? '',
    ...aliases,
    ...item.roleTags,
    ...item.lineups.map((lineup) => lineup.title),
  ];
  return searchableParts.some((text) => text.toLowerCase().includes(keyword));
}

/**
 * 判断单个式神条目是否符合指定的账号养成状态筛选条件。
 * @param item 式神推荐条目。
 * @param filter 账号养成状态筛选值。
 * @returns 未关联账号时仅 all 通过，关联账号后按对应状态或技能缺口判定。
 */
function matchesOwnership(item: ShikigamiRecommendationItem, filter: OwnershipFilter): boolean {
  if (filter === 'all') return true;
  /** 未关联账号时无法按账号练度筛选，显式返回 false 避免误报。 */
  if (!item.ownership) return false;
  if (filter === 'needs-work') {
    return item.ownership.status === 'usable' || item.ownership.status === 'needs-upgrade';
  }
  if (filter === 'needs-skill') {
    return (
      item.ownership.status !== 'unowned' &&
      item.ownership.targetSkillGap !== null &&
      item.ownership.targetSkillGap > 0
    );
  }
  return item.ownership.status === filter;
}

/**
 * 按指定排序键比较两条式神推荐记录，平局时回退到综合得分、出场数与中文名称稳定排序。
 * @param left 左侧式神条目。
 * @param right 右侧式神条目。
 * @param sortBy 当前选中的排序维度。
 * @returns 比较结果负数、零或正数。
 */
function compareItems(
  left: ShikigamiRecommendationItem,
  right: ShikigamiRecommendationItem,
  sortBy: ShikigamiSortKey,
): number {
  if (sortBy === 'appearances') {
    return (
      right.appearanceCount - left.appearanceCount ||
      right.categoryCount - left.categoryCount ||
      right.priorityScore - left.priorityScore ||
      left.name.localeCompare(right.name, 'zh-CN')
    );
  }
  if (sortBy === 'categories') {
    return (
      right.categoryCount - left.categoryCount ||
      right.appearanceCount - left.appearanceCount ||
      right.priorityScore - left.priorityScore ||
      left.name.localeCompare(right.name, 'zh-CN')
    );
  }
  if (sortBy === 'low-black-egg') {
    return (
      left.skillRecommendation.estimatedBlackEggsMin -
        right.skillRecommendation.estimatedBlackEggsMin ||
      left.skillRecommendation.estimatedBlackEggsTarget -
        right.skillRecommendation.estimatedBlackEggsTarget ||
      right.appearanceCount - left.appearanceCount ||
      right.categoryCount - left.categoryCount ||
      left.name.localeCompare(right.name, 'zh-CN')
    );
  }
  return compareTierReleaseDesc(left, right);
}

/**
 * 按当前筛选与排序条件过滤并排序式神推荐列表，不修改输入数组。
 * @param items 全量式神推荐列表。
 * @param filters 筛选与排序条件。
 * @returns 满足条件且按选定规则排好序的新数组。
 */
export function filterAndSortShikigamiRecommendations(
  items: readonly ShikigamiRecommendationItem[],
  filters: ShikigamiRecommendationFilters,
): readonly ShikigamiRecommendationItem[] {
  /** keyword 统一去除首尾空白并转小写以支持中英文大小写无关搜索。 */
  const keyword = filters.query.trim().toLowerCase();
  return items
    .filter((item) => {
      if (filters.tier !== 'all' && item.tier !== filters.tier) return false;
      if (filters.rarity !== 'all' && item.rarity !== filters.rarity) return false;
      if (
        filters.category !== 'all' &&
        !item.categoryStats.some((stat) => stat.categoryId === filters.category)
      ) {
        return false;
      }
      if (!matchesOwnership(item, filters.ownership)) return false;
      return matchesQuery(item, keyword);
    })
    .slice()
    .sort((left, right) => compareItems(left, right, filters.sortBy));
}
