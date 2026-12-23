/**
 * @file 阵容成员文本解析、标注基数统计、稀有度归一化及梯队评分纯辅助函数。
 */
import type { LineupRecommendation } from '../../lineup-recommendations/catalog';
import { resolveCanonicalHeroName } from '../data/hero-aliases';
import { SHIKIGAMI_TIER_ORDER } from './recommendation-constants';
import type {
  ShikigamiCategoryId,
  ShikigamiRarity,
  ShikigamiRecommendationItem,
  ShikigamiTier,
} from './recommendation-types';

/** 养成梯队展示次序索引，用于默认排序先按梯队分组。 */
const tierOrderRank = new Map<ShikigamiTier, number>(
  SHIKIGAMI_TIER_ORDER.map((tier, index) => [tier, index]),
);

/** 合法稀有度白名单，未识别图鉴稀有度统一归入未知。 */
const VALID_RARITIES = new Set<ShikigamiRarity>(['UR', 'SP', 'SSR', 'SR', 'R', 'N']);

/** 阵容标注统计基数汇总。 */
export interface AnnotatedLineupCounts {
  /** 目录总阵容套数。 */
  readonly totalLineupCount: number;
  /** 包含明确成员构成的有效阵容套数。 */
  readonly analyzedLineupCount: number;
  /** 仅含阵容码未标注成员的阵容套数。 */
  readonly unannotatedLineupCount: number;
  /** 各副本场景下已标注有效阵容总数。 */
  readonly categoryTotals: ReadonlyMap<ShikigamiCategoryId, number>;
}

/** 单套阵容中某位式神的固定位与备选位计数。 */
export interface HeroSlotPresence {
  /** 作为非斜线固定必选位出现的次数。 */
  directSlots: number;
  /** 作为斜线备选位出现的次数。 */
  altSlots: number;
}

/**
 * 规范化图鉴稀有度字段，未识别值保持未知。
 * @param raw 图鉴原始稀有度文本。
 * @returns 联合类型稀有度值。
 */
export function normalizeRarity(raw: string | null | undefined): ShikigamiRarity {
  return raw && VALID_RARITIES.has(raw as ShikigamiRarity) ? (raw as ShikigamiRarity) : '未知';
}

/**
 * 根据出场次数与覆盖场景数划分养成优先级梯队。
 * @param appearanceCount 唯一阵容出场总数。
 * @param categoryCount 覆盖的副本场景数量。
 * @returns 确定性养成梯队枚举值。
 */
export function resolveTier(appearanceCount: number, categoryCount: number): ShikigamiTier {
  if (appearanceCount >= 15 && categoryCount >= 4) return 'core';
  if (appearanceCount >= 6 || (appearanceCount >= 5 && categoryCount >= 3)) return 'high';
  if (appearanceCount >= 3) return 'situational';
  return 'niche';
}

/**
 * 计算综合推荐排序分值，兼顾出场数、固定位权重、跨场景泛用度与零黑蛋门槛。
 * @param appearanceCount 出场总数。
 * @param coreAppearanceCount 固定必选位出场数。
 * @param categoryCount 覆盖场景数。
 * @param estimatedBlackEggsMin 达到最低可用门槛所需的黑蛋数。
 * @returns 确定性综合排序分值。
 */
export function computePriorityScore(
  appearanceCount: number,
  coreAppearanceCount: number,
  categoryCount: number,
  estimatedBlackEggsMin: number,
): number {
  /** 零黑蛋门槛（R/SR 或 111 即可上场）给予温和加权，帮助回归与新玩家更快成型。 */
  const lowEggBonus = estimatedBlackEggsMin === 0 ? 4 : 0;
  return Number(
    (appearanceCount * 10 + coreAppearanceCount * 2 + categoryCount * 6 + lowEggBonus).toFixed(2),
  );
}

/**
 * 解析单套阵容成员文本，按规范式神名统计固定位与斜线备选位。
 * @param composition 阵容原稿成员文本。
 * @returns 按规范名聚合的槽位计数映射。
 */
export function parseLineupHeroPresence(composition: string): Map<string, HeroSlotPresence> {
  /** presence 按规范名称去重并保留同一阵容内的双号必选槽位数。 */
  const presence = new Map<string, HeroSlotPresence>();
  for (const token of composition.split('+').map((part) => part.trim())) {
    if (!token || token === '未注明' || token.startsWith('任意')) continue;
    const candidates = token
      .split('/')
      .map((part) => part.trim())
      .filter(Boolean);
    const isAlt = candidates.length > 1;
    for (const candidate of candidates) {
      const canonical = resolveCanonicalHeroName(candidate);
      const current = presence.get(canonical) ?? { directSlots: 0, altSlots: 0 };
      if (isAlt) current.altSlots += 1;
      else current.directSlots += 1;
      presence.set(canonical, current);
    }
  }
  return presence;
}

/**
 * 统计阵容集合的总数、已标注有效基数及分场景有效阵容数。
 * @param lineups 推荐阵容集合。
 * @returns 标注统计基数对象。
 */
export function countAnnotatedLineups(
  lineups: readonly LineupRecommendation[],
): AnnotatedLineupCounts {
  /** categoryTotals 只统计包含明确成员构成的阵容，保持使用率口径真实。 */
  const categoryTotals = new Map<ShikigamiCategoryId, number>();
  let analyzedLineupCount = 0;
  for (const lineup of lineups) {
    if (!lineup.composition.trim()) continue;
    analyzedLineupCount += 1;
    categoryTotals.set(lineup.categoryId, (categoryTotals.get(lineup.categoryId) ?? 0) + 1);
  }
  return {
    totalLineupCount: lineups.length,
    analyzedLineupCount,
    unannotatedLineupCount: lineups.length - analyzedLineupCount,
    categoryTotals,
  };
}

/**
 * 解析式神编号中的数字值，用于同上线日、同出场数时的稳定降序次级排序。
 * @param heroId 图鉴式神编号字符串。
 * @returns 可解析的整数编号，非数字编号返回 -1。
 */
function parseHeroNumericId(heroId: string): number {
  /** parsed 将纯数字图鉴编号转为整数，未知占位编号排在末尾。 */
  const parsed = Number(heroId);
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : -1;
}

/**
 * 默认推荐排序比较器：先按养成梯队顺序（核心必养→高频→场景补强→特定可选），
 * 同一梯队内按真实上线日期倒序（新式神在前，缺日期置后），同日期按出场数与编号降序。
 * @param left 左侧推荐条目。
 * @param right 右侧推荐条目。
 * @returns 负数表示 left 排在前面，正数表示 right 排在前面。
 */
export function compareTierReleaseDesc(
  left: ShikigamiRecommendationItem,
  right: ShikigamiRecommendationItem,
): number {
  /** tierDiff 保证高优先级梯队始终排在前面。 */
  const tierDiff = (tierOrderRank.get(left.tier) ?? 99) - (tierOrderRank.get(right.tier) ?? 99);
  if (tierDiff !== 0) return tierDiff;
  /** leftDate 与 rightDate 为 ISO YYYY-MM-DD 字符串，按字典序倒序即严格时间倒序。 */
  const leftDate = left.releaseDate ?? '';
  const rightDate = right.releaseDate ?? '';
  if (leftDate !== rightDate) return leftDate > rightDate ? -1 : 1;
  return (
    right.appearanceCount - left.appearanceCount ||
    parseHeroNumericId(right.heroId) - parseHeroNumericId(left.heroId) ||
    left.name.localeCompare(right.name, 'zh-CN')
  );
}
