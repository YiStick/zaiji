/** @file 纯筛选规则：按原文、式神和图鉴规范名称搜索，不修改资料顺序。 */
import type { LineupRecommendation, RecommendationFilters } from './recommendation-types';
import { recommendationHeroSearchText } from './recommendation-hero';

/** 资料为只读对象，按对象身份缓存文本；资料替换自动失效，不永久持有已卸载资料。 */
const searchTexts = new WeakMap<LineupRecommendation, string>();

/** 获取可检索原文与规范名称。@param entry 只读资料对象。@returns 统一大小写的缓存文本。 */
function searchText(entry: LineupRecommendation): string {
  /** cached 命中时不重复解析式神简称和规范名称。 */
  const cached = searchTexts.get(entry);
  if (cached !== undefined) return cached;
  /** text 保留操作说明、成员原文及规范名称，不能只索引标题。 */
  const text =
    `${entry.title} ${entry.composition} ${entry.notes} ${entry.originalAuthor ?? ''} ${entry.curator ?? ''} ${recommendationHeroSearchText(entry.composition)}`.toLocaleLowerCase(
      'zh-CN',
    );
  searchTexts.set(entry, text);
  return text;
}

/** 筛选推荐。@param entries 全部推荐。@param filters 当前筛选条件。@returns 保持原顺序的匹配资料。 */
export function filterRecommendations(
  entries: readonly LineupRecommendation[],
  filters: RecommendationFilters,
): LineupRecommendation[] {
  /** words 支持以空格组合关键词，大小写差异不影响 SP 等简称查询。 */
  const words = filters.query.trim().toLocaleLowerCase('zh-CN').split(/\s+/).filter(Boolean);
  return entries.filter((entry) => {
    if (filters.category && filters.category !== entry.categoryId) return false;
    if (filters.difficulty > 0 && filters.difficulty !== entry.difficulty) return false;
    if (words.length === 0) return true;
    /** haystack 命中只读资料索引，空关键词不生成索引。 */
    const haystack = searchText(entry);
    return words.every((word) => haystack.includes(word));
  });
}
