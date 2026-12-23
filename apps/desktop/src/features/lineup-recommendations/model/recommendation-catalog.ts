/** @file 加载并校验离线阵容资料分片，缺失或错误资料不以空列表冒充成功。 */
import { recommendationCategories } from '../data/categories';
import type { LineupRecommendation } from './recommendation-types';

/** 分片在推荐页面按需加载后才参与打包执行，不进入应用首屏依赖。 */
const shards = import.meta.glob<unknown>('../data/catalog/*.json', {
  eager: true,
  import: 'default',
});

/** 校验可选外部链接字段（仅接受空值或 http/https 链接）。@param value 原始字段值。@returns 规范化链接或 null。 */
function parseOptionalUrl(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string' || !/^https?:\/\/\S+$/.test(value.trim())) {
    throw new Error('阵容资料外链格式不正确');
  }
  return value.trim();
}

/** 校验单条资料。@param value 分片中的未知输入。@returns 明确类型的推荐资料，错误时抛出异常。 */
function parseRecommendation(value: unknown): LineupRecommendation {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('阵容资料格式不正确');
  /** row 是仅用于读取待校验字段的记录；category 由已登记分类确认。 */
  const row: Record<string, unknown> = Object.fromEntries(Object.entries(value));
  const category = recommendationCategories.find((item) => item.id === row.categoryId);
  if (
    typeof row.id !== 'string' ||
    !row.id ||
    typeof row.title !== 'string' ||
    !row.title ||
    !category ||
    typeof row.difficulty !== 'number' ||
    !Number.isInteger(row.difficulty) ||
    row.difficulty < 1 ||
    row.difficulty > 6 ||
    typeof row.schemeCode !== 'string' ||
    !/^\|TA\|[a-f0-9]{32}$/.test(row.schemeCode) ||
    typeof row.composition !== 'string' ||
    typeof row.notes !== 'string' ||
    (row.originalAuthor !== null && typeof row.originalAuthor !== 'string') ||
    (row.curator !== null && typeof row.curator !== 'string')
  )
    throw new Error('阵容资料字段不完整');
  return {
    id: row.id,
    title: row.title,
    categoryId: category.id,
    difficulty: row.difficulty,
    schemeCode: row.schemeCode,
    composition: row.composition,
    notes: row.notes,
    originalAuthor: row.originalAuthor,
    curator: row.curator,
    authorUrl: parseOptionalUrl(row.authorUrl),
    curatorUrl: parseOptionalUrl(row.curatorUrl),
  };
}

/** 加载离线分片并拒绝重复身份。@returns 与资料原顺序一致的全部推荐。 */
function loadRecommendations(): readonly LineupRecommendation[] {
  /** result 保留分片及记录顺序，seen 排除错误的重复稳定标识。 */
  const result: LineupRecommendation[] = [];
  const seen = new Set<string>();
  for (const path of Object.keys(shards).sort()) {
    /** input 在遍历之前验证数组边界。 */
    const input = shards[path];
    if (!Array.isArray(input)) throw new Error('阵容资料分片不可读取');
    for (const raw of input) {
      /** entry 只有通过字段验证后才能进入页面。 */
      const entry = parseRecommendation(raw);
      if (seen.has(entry.id)) throw new Error('阵容资料标识重复');
      seen.add(entry.id);
      result.push(entry);
    }
  }
  if (result.length === 0) throw new Error('阵容资料为空，请检查客户端资料文件');
  return result;
}

/** 已校验资料供同功能筛选和详情使用，不发起网络请求。 */
export const lineupRecommendations = loadRecommendations();
