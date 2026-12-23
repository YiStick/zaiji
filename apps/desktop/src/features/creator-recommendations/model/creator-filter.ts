/** @file 博主推荐的纯筛选、排序与动态计数规则，不依赖 React 或浏览器存储。 */
import { CREATOR_CATEGORIES, CREATOR_PLATFORMS } from './creator-catalog';
import { sortFilteredCreators } from './creator-sort';
import type { IndexedCreator } from './creator-sort';
import type {
  CreatorCategoryCounts,
  CreatorCategoryFilter,
  CreatorFilterState,
  CreatorPlatformCounts,
  CreatorPlatformFilter,
  CreatorProfile,
} from './creator-types';

/** 页面初始默认筛选状态。 */
export const DEFAULT_CREATOR_FILTERS: CreatorFilterState = {
  category: 'all',
  primaryOnly: false,
  platform: 'all',
  scene: '',
  query: '',
  favoritesOnly: false,
  sort: 'default',
};

/** 缓存每个只读博主对象的统一小写检索文本，避免重复拼接。 */
const searchTextCache = new WeakMap<CreatorProfile, string>();

/**
 * 构建单个博主的聚合检索文本并按对象引用缓存。
 * @param creator 只读博主档案。
 * @returns 转为中文小写后的可检索文本，涵盖名称、别称、标签、简介、平台昵称与仓库联动文案。
 */
function buildSearchText(creator: CreatorProfile): string {
  /** cached 命中时直接复用，减少输入搜索词时的分配开销。 */
  const cached = searchTextCache.get(creator);
  if (cached !== undefined) return cached;
  /** parts 汇集所有可读文本字段，确保中英文昵称与标签均可命中。 */
  const parts: string[] = [
    creator.name,
    creator.roleLabel,
    creator.summary,
    creator.activeEvidence,
    ...creator.tags,
  ];
  if (creator.aliases) parts.push(...creator.aliases);
  if (creator.repoLinks) {
    for (const link of creator.repoLinks) parts.push(link.label);
  }
  for (const platform of CREATOR_PLATFORMS) {
    const entry = creator.platforms[platform];
    if (!entry) continue;
    parts.push(entry.handle);
    if (entry.status === 'nickname' && entry.searchQuery) parts.push(entry.searchQuery);
    if (entry.note) parts.push(entry.note);
  }
  const normalized = parts.join(' ').toLocaleLowerCase('zh-CN');
  searchTextCache.set(creator, normalized);
  return normalized;
}

/**
 * 统计单个博主在四大主平台中已实名核验的直链数量。
 * @param creator 博主档案。
 * @returns 已核实主页直链条数（0 至 4）。
 */
export function countVerifiedPlatforms(creator: CreatorProfile): number {
  /** total 累加 status 为 verified 的平台条目数。 */
  let total = 0;
  for (const platform of CREATOR_PLATFORMS) {
    if (creator.platforms[platform]?.status === 'verified') total += 1;
  }
  return total;
}

/**
 * 判断博主是否属于目标赛道。
 * @param creator 博主档案。
 * @param category 目标赛道或 all。
 * @param primaryOnly 为 true 时仅匹配主攻赛道，否则同时包含兼顾赛道。
 * @returns 是否符合赛道条件。
 */
export function creatorMatchesCategory(
  creator: CreatorProfile,
  category: CreatorCategoryFilter,
  primaryOnly: boolean,
): boolean {
  if (category === 'all') return true;
  if (creator.primaryCategory === category) return true;
  if (primaryOnly) return false;
  return creator.secondaryCategories?.includes(category) ?? false;
}

/**
 * 判断博主是否满足场景词、关键词与收藏筛选条件。
 * @param creator 博主档案。
 * @param scene 已标准化的小写场景词。
 * @param words 已拆分的小写关键词数组。
 * @param favoritesOnly 是否仅看收藏。
 * @param favoriteIds 当前收藏 ID 集合。
 * @returns 是否满足通用筛选条件。
 */
function matchesCommonFilters(
  creator: CreatorProfile,
  scene: string,
  words: readonly string[],
  favoritesOnly: boolean,
  favoriteIds: ReadonlySet<string>,
): boolean {
  if (favoritesOnly && !favoriteIds.has(creator.id)) return false;
  if (!scene && words.length === 0) return true;
  /** haystack 为该博主的缓存检索全文。 */
  const haystack = buildSearchText(creator);
  if (scene && !haystack.includes(scene)) return false;
  return words.every((word) => haystack.includes(word));
}

/**
 * 将自由输入关键词拆分为小写词条列表。
 * @param query 原始搜索词。
 * @returns 非空小写关键词数组。
 */
function parseQueryWords(query: string): string[] {
  return query.trim().toLocaleLowerCase('zh-CN').split(/\s+/).filter(Boolean);
}

/**
 * 按赛道、主攻开关、平台、高频场景词、关键词、收藏及排序规则输出博主列表。
 * @param creators 全部博主档案。
 * @param filters 当前筛选与排序条件。
 * @param favoriteIds 已收藏博主 ID 集合，默认空集合。
 * @returns 过滤并排序后的新数组，不修改输入列表。
 */
export function filterCreators(
  creators: readonly CreatorProfile[],
  filters: CreatorFilterState,
  favoriteIds: ReadonlySet<string> = new Set(),
): CreatorProfile[] {
  /** normalizedScene 与 words 预处理一次，供全表过滤复用。 */
  const normalizedScene = filters.scene.trim().toLocaleLowerCase('zh-CN');
  const words = parseQueryWords(filters.query);
  /** indexed 保留原始索引，确保各种排序模式下平手顺序稳定。 */
  const indexed: IndexedCreator[] = [];
  for (let index = 0; index < creators.length; index += 1) {
    const creator = creators[index];
    if (!creatorMatchesCategory(creator, filters.category, filters.primaryOnly)) continue;
    if (filters.platform !== 'all' && !creator.platforms[filters.platform]) continue;
    if (
      !matchesCommonFilters(creator, normalizedScene, words, filters.favoritesOnly, favoriteIds)
    ) {
      continue;
    }
    indexed.push({ creator, index });
  }
  sortFilteredCreators(indexed, filters, normalizedScene, favoriteIds, countVerifiedPlatforms);
  return indexed.map((item) => item.creator);
}

/**
 * 计算当前除赛道外其余筛选条件下，各赛道的动态博主数量。
 * @param creators 全部博主档案。
 * @param filters 当前筛选条件（忽略 filters.category，保留 primaryOnly 与其余条件）。
 * @param favoriteIds 已收藏博主 ID 集合，默认空集合。
 * @returns 包含 all、pve、pvp、guild 的动态计数对象。
 */
export function countCreatorsByCategory(
  creators: readonly CreatorProfile[],
  filters: CreatorFilterState,
  favoriteIds: ReadonlySet<string> = new Set(),
): CreatorCategoryCounts {
  /** normalizedScene、words 与 counts 统计每个赛道可命中的人数。 */
  const normalizedScene = filters.scene.trim().toLocaleLowerCase('zh-CN');
  const words = parseQueryWords(filters.query);
  const counts: Record<CreatorCategoryFilter, number> = { all: 0, pve: 0, pvp: 0, guild: 0 };
  for (const creator of creators) {
    if (filters.platform !== 'all' && !creator.platforms[filters.platform]) continue;
    if (
      !matchesCommonFilters(creator, normalizedScene, words, filters.favoritesOnly, favoriteIds)
    ) {
      continue;
    }
    counts.all += 1;
    for (const category of CREATOR_CATEGORIES) {
      if (creatorMatchesCategory(creator, category, filters.primaryOnly)) counts[category] += 1;
    }
  }
  return counts;
}

/**
 * 计算当前除平台外其余筛选条件下，各平台的动态博主数量。
 * @param creators 全部博主档案。
 * @param filters 当前筛选条件（忽略 filters.platform，保留赛道与其余条件）。
 * @param favoriteIds 已收藏博主 ID 集合，默认空集合。
 * @returns 包含 all 与四大平台的动态计数对象。
 */
export function countCreatorsByPlatform(
  creators: readonly CreatorProfile[],
  filters: CreatorFilterState,
  favoriteIds: ReadonlySet<string> = new Set(),
): CreatorPlatformCounts {
  /** normalizedScene、words 与 counts 统计当前赛道和搜索条件下各平台覆盖人数。 */
  const normalizedScene = filters.scene.trim().toLocaleLowerCase('zh-CN');
  const words = parseQueryWords(filters.query);
  const counts: Record<CreatorPlatformFilter, number> = {
    all: 0,
    bilibili: 0,
    douyin: 0,
    xiaohongshu: 0,
    weibo: 0,
  };
  for (const creator of creators) {
    if (!creatorMatchesCategory(creator, filters.category, filters.primaryOnly)) continue;
    if (
      !matchesCommonFilters(creator, normalizedScene, words, filters.favoritesOnly, favoriteIds)
    ) {
      continue;
    }
    counts.all += 1;
    for (const platform of CREATOR_PLATFORMS) {
      if (creator.platforms[platform]) counts[platform] += 1;
    }
  }
  return counts;
}
