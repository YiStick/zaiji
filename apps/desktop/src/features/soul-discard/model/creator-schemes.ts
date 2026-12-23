/** @file 公开近 180 天内已核对的博主方案；只重建二维码，不将载荷冒充游戏文字码。 */
import diaoge from '../data/diaoge-schemes.json';
import fang from '../data/fang-schemes.json';
import night from '../data/night-schemes.json';
import { DEFAULT_CREATOR_MAX_AGE_DAYS, publishCreatorCollections } from './creator-publication';
import { detectCreatorPlatform } from './creator-sources';
import type { CreatorPlatform, CreatorScheme } from './discard-types';

/** 近 180 天已核验且弃置+强化成对完整的博主方案目录（抖音吊哥 + yys方寒 + 夜笙）。 */
export const creatorSchemes: readonly CreatorScheme[] = publishCreatorCollections(
  [
    { author: '抖音吊哥', tiers: ['通用'], entries: diaoge },
    { author: 'yys方寒', tiers: ['新手', '中练度', '高练度'], entries: fang },
    { author: '夜笙从小就很困', tiers: ['中高练度'], entries: night },
  ],
  { maxAgeDays: DEFAULT_CREATOR_MAX_AGE_DAYS },
);

/** 按名称拼音字母顺序列出作者，忽略共同的 yys 游戏前缀。@param schemes 已核对资料。@returns 去重且稳定排序的作者名称。 */
export function sortedCreatorNames(schemes: readonly CreatorScheme[]): string[] {
  /** collator 按中文拼音及拉丁名称比较，不改变实际展示名称。 */
  const collator = new Intl.Collator('zh-CN-u-co-pinyin', { sensitivity: 'base', numeric: true });
  return [...new Set(schemes.map((entry) => entry.author))].sort((left, right) =>
    collator.compare(left.replace(/^yys\s*/i, ''), right.replace(/^yys\s*/i, '')),
  );
}

/**
 * 按作者、分类、练度与来源平台筛选博主方案。
 * @param schemes 原始方案列表。
 * @param author 作者名或空串。
 * @param kind 分类（discard / enhance）或空串。
 * @param tier 练度或空串。
 * @param platform 可选四大平台过滤（bilibili / weibo / douyin / xiaohongshu）或空串。
 * @returns 按发布时间降序排列的匹配方案。
 */
export function filterCreatorSchemes(
  schemes: readonly CreatorScheme[],
  author: string,
  kind: string,
  tier: string,
  platform: CreatorPlatform | '' = '',
): CreatorScheme[] {
  return schemes
    .filter(
      (entry) =>
        (!author || entry.author === author) &&
        (!kind || entry.kind === kind) &&
        (!tier || entry.tier === tier) &&
        (!platform || detectCreatorPlatform(entry) === platform),
    )
    .sort((left, right) => right.published.localeCompare(left.published));
}
