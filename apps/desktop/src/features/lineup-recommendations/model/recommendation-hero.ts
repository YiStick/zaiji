/** @file 攻略成员的规范名称和头像匹配，未知名称保留原文，不借用相似式神头像。 */
import { shikigamiCatalog } from '../../../shared/catalog/shikigami-catalog';
import { recommendationHeroAliases } from '../data/hero-aliases';

/** 图鉴按完整名称索引，只在推荐页面加载时建立一次。 */
const heroesByName = new Map(Object.values(shikigamiCatalog).map((entry) => [entry.name, entry]));

/** 匹配单个成员简称。@param originalName 原稿成员名。@returns 规范名称和可靠的头像地址。 */
export function resolveRecommendationHero(originalName: string): {
  /** 名称保留可识别图鉴名称或原文，头像缺失不借用相似式神。 */
  name: string;
  avatar: string | null;
} {
  /** alias 仅统一 SP 前缀大小写，canonicalName 只接受显式简称表或完整图鉴名称。 */
  const alias = originalName.trim().replace(/^sp/i, 'SP');
  const canonicalName = recommendationHeroAliases[alias] ?? alias;
  const hero = heroesByName.get(canonicalName);
  return { name: hero?.name ?? originalName, avatar: hero?.avatar ?? null };
}

/** 为检索补充规范名称。@param composition 原稿成员表达。@returns 原顺序的可检索完整名称。 */
export function recommendationHeroSearchText(composition: string): string {
  return composition
    .split(/[+/]/)
    .map((name) => resolveRecommendationHero(name).name)
    .join(' ');
}
