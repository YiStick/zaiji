/** @file 构建游戏资产式神页签总览模型：图鉴统计、达摩计数、分解检测、未收录提示与上线倒序分组。 */
import type { AccountSnapshot, DataRow } from '../../../shared/types/account-types';
import {
  buildDarumaStats,
  compareHeroReleaseDesc,
  extractHeroSkillState,
  FULL_HERO_CATALOG,
  resolveHeroCategory,
} from './hero-overview-helpers';
import {
  ALL_OVERVIEW_CATEGORIES,
  DECOMPOSED_CATEGORIES,
  HERO_CATEGORY_META,
  TOP_RARITY_CATEGORIES,
  type HeroAlertGroup,
  type HeroOverviewCardItem,
  type HeroOverviewCategory,
  type HeroOverviewDataState,
  type HeroOverviewModel,
  type HeroOverviewSection,
  type RarityStatItem,
} from './hero-overview-types';
import { isProfileCollectionId } from './profile-collection-roster';

/** 图鉴索引单条记录。 */
interface CatalogItem {
  readonly heroId: string;
  readonly name: string;
  readonly avatar: string | null;
  readonly releaseDate: string | null;
}

/** 按分类整理并按上线倒序排列的静态图鉴索引（只构建一次）。 */
const CATALOG_BY_CATEGORY: ReadonlyMap<HeroOverviewCategory, readonly CatalogItem[]> = (() => {
  const map = new Map<HeroOverviewCategory, CatalogItem[]>(
    ALL_OVERVIEW_CATEGORIES.map((category) => [category, []]),
  );
  for (const [heroId, entry] of Object.entries(FULL_HERO_CATALOG)) {
    const category = resolveHeroCategory(heroId, entry.rarity);
    if (!category) continue;
    map.get(category)?.push({
      heroId,
      name: entry.name ?? `未知式神（ID ${heroId}）`,
      avatar: entry.avatar ?? null,
      releaseDate: entry.releaseDate ?? null,
    });
  }
  for (const list of map.values()) list.sort(compareHeroReleaseDesc);
  return map;
})();

/**
 * 构建式神页签总览完整视图模型。
 * @param snapshot 当前账号快照。
 * @param heroRows buildAccountLists 生成的式神汇总行。
 * @returns 顶部统计、分解检测、未收录列表及上线倒序卡片分组。
 */
export function buildHeroOverview(
  snapshot: AccountSnapshot,
  heroRows: readonly DataRow[] | null | undefined,
): HeroOverviewModel {
  const heroesState: HeroOverviewDataState = snapshot.errors?.heroes
    ? 'failed'
    : Array.isArray(heroRows)
      ? 'ready'
      : 'unread';
  const rawCollected = snapshot.collected_hero_ids;
  const collectionState: HeroOverviewDataState = snapshot.errors?.collected_hero_ids
    ? 'failed'
    : Array.isArray(rawCollected) && rawCollected.every(isProfileCollectionId)
      ? 'ready'
      : 'unread';
  const collectedSet = new Set(collectionState === 'ready' ? (rawCollected ?? []).map(String) : []);
  const rowById = new Map<string, DataRow>();
  for (const row of heroRows ?? []) {
    if (row.heroId != null) rowById.set(String(row.heroId), row);
  }

  const rarityStats: RarityStatItem[] = TOP_RARITY_CATEGORIES.map((category) => {
    const entries = CATALOG_BY_CATEGORY.get(category) ?? [];
    const total = entries.length;
    const collected =
      collectionState === 'ready'
        ? entries.filter((item) => collectedSet.has(item.heroId)).length
        : null;
    const ownedKinds =
      heroesState === 'ready'
        ? entries.filter((item) => Number(rowById.get(item.heroId)?.count ?? 0) > 0).length
        : null;
    return {
      category,
      label: HERO_CATEGORY_META[category].label,
      collected,
      total,
      complete: collected !== null && total > 0 && collected === total,
      ownedKinds,
    };
  });

  const decomposedGroups: HeroAlertGroup[] = [];
  if (collectionState === 'ready' && heroesState === 'ready') {
    for (const category of DECOMPOSED_CATEGORIES) {
      const heroes = (CATALOG_BY_CATEGORY.get(category) ?? [])
        .filter(
          (item) =>
            collectedSet.has(item.heroId) && Number(rowById.get(item.heroId)?.count ?? 0) === 0,
        )
        .map(({ heroId, name }) => ({ heroId, name }));
      if (heroes.length > 0)
        decomposedGroups.push({ category, label: HERO_CATEGORY_META[category].label, heroes });
    }
  }

  const uncollectedGroups: HeroAlertGroup[] = [];
  if (collectionState === 'ready') {
    for (const category of ALL_OVERVIEW_CATEGORIES) {
      const heroes = (CATALOG_BY_CATEGORY.get(category) ?? [])
        .filter((item) => !collectedSet.has(item.heroId))
        .map(({ heroId, name }) => ({ heroId, name }));
      if (heroes.length > 0)
        uncollectedGroups.push({ category, label: HERO_CATEGORY_META[category].label, heroes });
    }
  }

  /** 收集账号中不在本地图鉴但带有有效稀有度的真实持有式神，避免新式神被静默丢弃。 */
  const extraOwnedByCategory = new Map<HeroOverviewCategory, HeroOverviewCardItem[]>();
  if (heroesState === 'ready') {
    for (const [heroId, row] of rowById.entries()) {
      if (Object.hasOwn(FULL_HERO_CATALOG, heroId)) continue;
      const count = typeof row.count === 'number' && Number.isFinite(row.count) ? row.count : 0;
      if (count <= 0) continue;
      const category = resolveHeroCategory(
        heroId,
        typeof row.rarity === 'string' ? row.rarity : null,
      );
      if (!category) continue;
      const skill = extractHeroSkillState(row.skills);
      const list = extraOwnedByCategory.get(category) ?? [];
      list.push({
        heroId,
        name: String(row.canonicalName ?? row.name ?? `未知式神（ID ${heroId}）`),
        avatar: typeof row.avatar === 'string' ? row.avatar : null,
        count,
        ...skill,
        releaseDate: null,
        category,
      });
      extraOwnedByCategory.set(category, list);
    }
  }

  const sections: HeroOverviewSection[] = ALL_OVERVIEW_CATEGORIES.map((category) => {
    const entries = CATALOG_BY_CATEGORY.get(category) ?? [];
    const items: HeroOverviewCardItem[] = [];
    let ownedCopies = 0;
    if (heroesState === 'ready') {
      for (const entry of entries) {
        const row = rowById.get(entry.heroId);
        const count = typeof row?.count === 'number' && Number.isFinite(row.count) ? row.count : 0;
        if (count <= 0) continue;
        ownedCopies += count;
        const skill = extractHeroSkillState(row?.skills);
        items.push({
          heroId: entry.heroId,
          name: entry.name,
          avatar: entry.avatar ?? (typeof row?.avatar === 'string' ? row.avatar : null),
          count,
          ...skill,
          releaseDate: entry.releaseDate,
          category,
        });
      }
      const extras = (extraOwnedByCategory.get(category) ?? []).sort(compareHeroReleaseDesc);
      for (const extra of extras) {
        ownedCopies += extra.count;
        items.push(extra);
      }
    }
    const ownedCatalogKinds = items.filter((item) =>
      Object.hasOwn(FULL_HERO_CATALOG, item.heroId),
    ).length;
    return {
      category,
      title: HERO_CATEGORY_META[category].sectionTitle,
      ownedKinds: items.length,
      totalKinds: entries.length,
      ownedCopies,
      missingKinds: Math.max(0, entries.length - ownedCatalogKinds),
      items,
    };
  });

  return {
    heroesState,
    collectionState,
    rarityStats,
    darumaStats: buildDarumaStats(snapshot, rowById, heroesState),
    decomposed: {
      total: decomposedGroups.reduce((sum, group) => sum + group.heroes.length, 0),
      groups: decomposedGroups,
    },
    uncollected: {
      total: uncollectedGroups.reduce((sum, group) => sum + group.heroes.length, 0),
      groups: uncollectedGroups,
    },
    sections,
  };
}
