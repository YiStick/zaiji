/** @file 管理式神推荐页的统计派生、组合筛选、卡片分页与当前详情式神状态。 */
import { useCallback, useMemo, useState } from 'react';
/** 卡片分页支持的数量，所有功能使用相同选项。 */
export const CARD_PAGE_SIZES = [8, 9, 12] as const;
/** 卡片每页数量仅接受规范中的三个选项。 */
export type CardPageSize = (typeof CARD_PAGE_SIZES)[number];
/** 卡片列表初次打开时默认显示十二项。 */
const DEFAULT_CARD_PAGE_SIZE: CardPageSize = 12;
import { paginationRange } from '../../../shared/pagination';
import type { AccountSnapshot } from '../../../shared/types/account-types';
import { filterAndSortShikigamiRecommendations } from '../model/recommendation-query';
import {
  buildShikigamiOverview,
  buildShikigamiRecommendations,
} from '../model/recommendation-stats';
import { DEFAULT_SHIKIGAMI_FILTERS } from '../model/recommendation-types';
import type {
  ShikigamiRecommendationFilters,
  ShikigamiRecommendationItem,
  ShikigamiRecommendationOverview,
} from '../model/recommendation-types';

/** 式神推荐页 Hook 的稳定返回契约。 */
export interface UseShikigamiRecommendationsResult {
  /** 当前生效的筛选与排序条件（无账号时自动归一化 ownership 为 all）。 */
  readonly filters: ShikigamiRecommendationFilters;
  /** 页面顶部总览统计与可选账号进度。 */
  readonly overview: ShikigamiRecommendationOverview;
  /** 筛选排序后的全部命中式神。 */
  readonly filtered: readonly ShikigamiRecommendationItem[];
  /** 当前分页页码内展示的式神列表。 */
  readonly visible: readonly ShikigamiRecommendationItem[];
  /** 从零开始的有效当前页码与总页数。 */
  readonly currentPage: number;
  readonly totalPages: number;
  /** 每页卡片数量（8 / 9 / 12）。 */
  readonly cardSize: CardPageSize;
  /** 当前在详情弹框中打开的式神条目，关闭时为 null。 */
  readonly selectedItem: ShikigamiRecommendationItem | null;
  /** 更新筛选或排序条件并重置到第一页。 */
  readonly changeFilters: (next: ShikigamiRecommendationFilters) => void;
  /** 清空所有筛选并回到默认排序第一页。 */
  readonly resetFilters: () => void;
  /** 切换当前页码。 */
  readonly setPage: (page: number) => void;
  /** 切换每页卡片数量并回到第一页。 */
  readonly changeCardSize: (size: CardPageSize) => void;
  /** 打开或关闭式神详情弹框。 */
  readonly openDetail: (item: ShikigamiRecommendationItem) => void;
  readonly closeDetail: () => void;
}

/**
 * 组合式神推荐统计、筛选、分页与详情选择状态；未读取账号时保持完整可浏览。
 * @param snapshot 当前选中角色的账号快照，无角色时为 null。
 * @returns 供页面与展示组件消费的派生数据与交互动作。
 */
export function useShikigamiRecommendations(
  snapshot: AccountSnapshot | null,
): UseShikigamiRecommendationsResult {
  /** filters 保存用户主动设置的检索条件，page 与 cardSize 控制分页，selectedHeroId 跟随快照同步详情。 */
  const [filters, setFilters] = useState<ShikigamiRecommendationFilters>(DEFAULT_SHIKIGAMI_FILTERS);
  const [page, setPage] = useState(0);
  const [cardSize, setCardSize] = useState<CardPageSize>(DEFAULT_CARD_PAGE_SIZE);
  const [selectedHeroId, setSelectedHeroId] = useState<string | null>(null);

  /** allItems 与 overview 仅在账号快照变化时重算。 */
  const allItems = useMemo(() => buildShikigamiRecommendations(snapshot), [snapshot]);
  const overview = useMemo(() => buildShikigamiOverview(allItems, snapshot), [allItems, snapshot]);

  /** 未关联账号时忽略残留的账号练度筛选，防止切换角色后出现空榜。 */
  const effectiveFilters = useMemo<ShikigamiRecommendationFilters>(
    () => (overview.accountLinked ? filters : { ...filters, ownership: 'all' }),
    [filters, overview.accountLinked],
  );

  /** filtered 缓存筛选排序结果，并按共享 paginationRange 裁出当前页切片。 */
  const filtered = useMemo(
    () => filterAndSortShikigamiRecommendations(allItems, effectiveFilters),
    [allItems, effectiveFilters],
  );
  const { current, pages } = paginationRange(filtered.length, cardSize, page);
  const visible = useMemo(
    () => filtered.slice(current * cardSize, (current + 1) * cardSize),
    [filtered, current, cardSize],
  );

  /** 通过稳定 heroId 查找详情条目，切换账号角色时弹框内的练度对比自动刷新。 */
  const selectedItem = useMemo(
    () =>
      selectedHeroId === null
        ? null
        : (allItems.find((item) => item.heroId === selectedHeroId) ?? null),
    [allItems, selectedHeroId],
  );

  /** 更新筛选条件并回到首页。 */
  const changeFilters = useCallback((next: ShikigamiRecommendationFilters): void => {
    setFilters(next);
    setPage(0);
  }, []);

  /** 重置为默认筛选与排序并回到首页。 */
  const resetFilters = useCallback((): void => {
    setFilters(DEFAULT_SHIKIGAMI_FILTERS);
    setPage(0);
  }, []);

  /** 变更每页显示卡片数量并回到首页。 */
  const changeCardSize = useCallback((size: CardPageSize): void => {
    setCardSize(size);
    setPage(0);
  }, []);

  /** 记录打开详情的式神编号。 */
  const openDetail = useCallback((item: ShikigamiRecommendationItem): void => {
    setSelectedHeroId(item.heroId);
  }, []);

  /** 关闭式神详情弹框。 */
  const closeDetail = useCallback((): void => {
    setSelectedHeroId(null);
  }, []);

  return {
    filters: effectiveFilters,
    overview,
    filtered,
    visible,
    currentPage: current,
    totalPages: pages,
    cardSize,
    selectedItem,
    changeFilters,
    resetFilters,
    setPage,
    changeCardSize,
    openDetail,
    closeDetail,
  };
}
