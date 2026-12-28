/**
 * @file 式神推荐公共统计入口，组合离线阵容聚合结果与当前账号快照练度对比。
 */
import type { AccountSnapshot } from '../../../shared/types/account-types';
import { lineupRecommendations } from '../../lineup-recommendations/catalog';
import type { LineupRecommendation } from '../../lineup-recommendations/catalog';
import { evaluateShikigamiOwnership } from './recommendation-account';
import { buildBaseRecommendations, countAnnotatedLineups } from './recommendation-aggregation';
import { buildAccountHeroIndex } from './recommendation-skill-order';
import type {
  ShikigamiAccountSummary,
  ShikigamiRecommendationItem,
  ShikigamiRecommendationOverview,
  ShikigamiTier,
} from './recommendation-types';

/** 离线默认阵容目录的基础聚合缓存，切换账号或筛选时不重复统计全量阵容。 */
const defaultBaseRecommendations = buildBaseRecommendations(lineupRecommendations);

/**
 * 构建完整式神推荐列表；传入账号快照时自动附加持有与练度缺口信息。
 * @param snapshot 当前账号快照，未读取时可省略或传 null。
 * @param lineups 可选自定义阵容集合，默认使用离线推荐阵容目录。
 * @returns 推荐式神列表，默认按综合推荐优先级排序。
 */
export function buildShikigamiRecommendations(
  snapshot?: AccountSnapshot | null,
  lineups?: readonly LineupRecommendation[],
): readonly ShikigamiRecommendationItem[] {
  /** baseItems 复用默认目录缓存，传入自定义阵容时实时计算。 */
  const baseItems = lineups ? buildBaseRecommendations(lineups) : defaultBaseRecommendations;
  const accountIndex = buildAccountHeroIndex(snapshot);
  if (!accountIndex) return baseItems;
  return baseItems.map((item) => ({
    ...item,
    ownership: evaluateShikigamiOwnership(item.heroId, item.skillRecommendation, accountIndex),
  }));
}

/**
 * 汇总页面顶部总览指标，包括目录阵容统计、各梯队人数与账号练度概览。
 * @param items 当前推荐式神全量列表（建议传入未筛选全量列表）。
 * @param snapshot 当前账号快照，用于确认账号关联状态。
 * @param lineups 可选自定义阵容集合，默认使用离线推荐阵容目录。
 * @returns 总览统计数据对象。
 */
export function buildShikigamiOverview(
  items: readonly ShikigamiRecommendationItem[],
  snapshot?: AccountSnapshot | null,
  lineups: readonly LineupRecommendation[] = lineupRecommendations,
): ShikigamiRecommendationOverview {
  /** counts 记录目录总套数及已标注有效基数。 */
  const counts = countAnnotatedLineups(lineups);
  const tierCounts: Record<ShikigamiTier, number> = {
    core: 0,
    high: 0,
    situational: 0,
    niche: 0,
  };
  let ownedCount = 0;
  let readyCount = 0;
  let usableCount = 0;
  let needsUpgradeCount = 0;
  let unownedCount = 0;
  let coreOwnedCount = 0;
  let coreReadyCount = 0;
  for (const item of items) {
    tierCounts[item.tier] += 1;
    if (!item.ownership) continue;
    if (item.ownership.status === 'unowned') {
      unownedCount += 1;
      continue;
    }
    ownedCount += 1;
    if (item.tier === 'core') coreOwnedCount += 1;
    if (item.ownership.status === 'ready') {
      readyCount += 1;
      if (item.tier === 'core') coreReadyCount += 1;
    } else if (item.ownership.status === 'usable') {
      usableCount += 1;
    } else {
      needsUpgradeCount += 1;
    }
  }
  const rawHeroError = snapshot?.errors?.heroes;
  const heroesReadError = rawHeroError ? rawHeroError.trim() || '未知读取异常' : null;
  const accountLinked = Boolean(snapshot && !heroesReadError && Array.isArray(snapshot.heroes));
  const heroesUnreadInSnapshot = Boolean(
    snapshot && !heroesReadError && !Array.isArray(snapshot.heroes),
  );
  const accountSummary: ShikigamiAccountSummary | null = accountLinked
    ? {
        ownedCount,
        readyCount,
        usableCount,
        needsUpgradeCount,
        unownedCount,
        coreOwnedCount,
        coreReadyCount,
        coreTotalCount: tierCounts.core,
      }
    : null;
  return {
    totalLineupCount: counts.totalLineupCount,
    analyzedLineupCount: counts.analyzedLineupCount,
    unannotatedLineupCount: counts.unannotatedLineupCount,
    totalShikigamiCount: items.length,
    tierCounts,
    accountLinked,
    accountSummary,
    heroesReadError,
    heroesUnreadInSnapshot,
  };
}
