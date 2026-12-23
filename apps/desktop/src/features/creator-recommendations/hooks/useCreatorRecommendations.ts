/** @file 博主推荐页面状态管理 Hook，协调筛选、收藏持久化、详情弹框与复制提示。 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ALL_CREATORS } from '../model/creator-catalog';
import {
  DEFAULT_CREATOR_FILTERS,
  countCreatorsByCategory,
  countCreatorsByPlatform,
  countVerifiedPlatforms,
  filterCreators,
} from '../model/creator-filter';
import type {
  CreatorCategoryFilter,
  CreatorFilterState,
  CreatorPlatformFilter,
  CreatorProfile,
  CreatorSortMode,
} from '../model/creator-types';
import { loadCreatorFavorites, toggleCreatorFavorite } from '../services/creator-favorites';

/** 复制反馈提示自动消失的延迟毫秒数。 */
const TOAST_DURATION_MS = 2400;

/** 未启用收藏筛选或收藏排序时复用的空集合，避免点赞收藏触发全表重复过滤与计数。 */
const EMPTY_FAVORITE_IDS: ReadonlySet<string> = new Set();

/** 全库已核实主页直链总数，静态数据不变故在模块初始化时统计一次。 */
const TOTAL_VERIFIED_LINKS = ALL_CREATORS.reduce(
  (sum, creator) => sum + countVerifiedPlatforms(creator),
  0,
);

/**
 * 判断筛选状态是否偏离初始默认值，用于控制重置按钮展示。
 * @param filters 当前筛选条件。
 * @returns 只要任意筛选或排序项非默认即返回 true。
 */
function isFilterDirty(filters: CreatorFilterState): boolean {
  return (
    filters.category !== DEFAULT_CREATOR_FILTERS.category ||
    filters.primaryOnly !== DEFAULT_CREATOR_FILTERS.primaryOnly ||
    filters.platform !== DEFAULT_CREATOR_FILTERS.platform ||
    filters.scene !== DEFAULT_CREATOR_FILTERS.scene ||
    filters.query.trim().length > 0 ||
    filters.favoritesOnly !== DEFAULT_CREATOR_FILTERS.favoritesOnly ||
    filters.sort !== DEFAULT_CREATOR_FILTERS.sort
  );
}

/**
 * 管理博主推荐页的筛选条件、收藏持久化、详情弹框与剪贴板提示。
 * @returns 页面视图所需的派生数据与稳定事件回调集合。
 */
export function useCreatorRecommendations() {
  /** filters 控制筛选排序；favoriteIds 初始化读取本地收藏；activeCreator 与 toast 管理弹框及提示。 */
  const [filters, setFilters] = useState<CreatorFilterState>(DEFAULT_CREATOR_FILTERS);
  const [favoriteIds, setFavoriteIds] = useState<Set<string>>(() => loadCreatorFavorites());
  const [activeCreator, setActiveCreator] = useState<CreatorProfile | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  /** toastTimerRef 保存提示自动隐藏定时器，卸载或重复提示时及时清理。 */
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  /** 显示短暂提示并在超时后自动清理。@param message 待展示提示文本。@returns 无返回值。 */
  const showToast = useCallback((message: string) => {
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    setToast(message);
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, TOAST_DURATION_MS);
  }, []);

  const dismissToast = useCallback(() => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToast(null);
  }, []);

  const setCategory = useCallback((category: CreatorCategoryFilter) => {
    setFilters((prev) => ({
      ...prev,
      category,
      primaryOnly: category === 'all' ? false : prev.primaryOnly,
    }));
  }, []);
  const setPrimaryOnly = useCallback((primaryOnly: boolean) => {
    setFilters((prev) => ({ ...prev, primaryOnly }));
  }, []);
  const setPlatform = useCallback((platform: CreatorPlatformFilter) => {
    setFilters((prev) => ({ ...prev, platform }));
  }, []);
  const toggleScene = useCallback((scene: string) => {
    setFilters((prev) => ({ ...prev, scene: prev.scene === scene ? '' : scene }));
  }, []);
  const setQuery = useCallback((query: string) => {
    setFilters((prev) => ({ ...prev, query }));
  }, []);
  const toggleFavoritesOnly = useCallback(() => {
    setFilters((prev) => ({ ...prev, favoritesOnly: !prev.favoritesOnly }));
  }, []);
  const setSort = useCallback((sort: CreatorSortMode) => {
    setFilters((prev) => ({ ...prev, sort }));
  }, []);
  const resetFilters = useCallback(() => {
    setFilters(DEFAULT_CREATOR_FILTERS);
  }, []);
  const toggleFavorite = useCallback((creatorId: string) => {
    setFavoriteIds(toggleCreatorFavorite(creatorId));
  }, []);
  const openCreator = useCallback((creator: CreatorProfile) => {
    setActiveCreator(creator);
  }, []);
  const closeCreator = useCallback(() => {
    setActiveCreator(null);
  }, []);

  const copyText = useCallback(
    async (text: string, successMessage: string) => {
      try {
        if (!navigator.clipboard?.writeText) throw new Error('clipboard unavailable');
        await navigator.clipboard.writeText(text);
        showToast(successMessage);
      } catch {
        showToast(`复制失败，请手动复制：${text}`);
      }
    },
    [showToast],
  );

  /** 未开启收藏筛选或收藏优先排序时隔离 favoriteIds 依赖，避免单卡收藏触发整表重筛与重计。 */
  const filterFavorites = filters.favoritesOnly ? favoriteIds : EMPTY_FAVORITE_IDS;
  const listFavorites =
    filters.favoritesOnly || filters.sort === 'favorites-first' ? favoriteIds : EMPTY_FAVORITE_IDS;
  const filteredCreators = useMemo(
    () => filterCreators(ALL_CREATORS, filters, listFavorites),
    [filters, listFavorites],
  );
  const categoryCounts = useMemo(
    () => countCreatorsByCategory(ALL_CREATORS, filters, filterFavorites),
    [filters, filterFavorites],
  );
  const platformCounts = useMemo(
    () => countCreatorsByPlatform(ALL_CREATORS, filters, filterFavorites),
    [filters, filterFavorites],
  );
  const hasActiveFilters = useMemo(() => isFilterDirty(filters), [filters]);

  return {
    filters,
    favoriteIds,
    activeCreator,
    toast,
    filteredCreators,
    categoryCounts,
    platformCounts,
    totalCreators: ALL_CREATORS.length,
    totalVerifiedLinks: TOTAL_VERIFIED_LINKS,
    hasActiveFilters,
    setCategory,
    setPrimaryOnly,
    setPlatform,
    toggleScene,
    setQuery,
    toggleFavoritesOnly,
    setSort,
    resetFilters,
    toggleFavorite,
    openCreator,
    closeCreator,
    copyText,
    dismissToast,
  };
}
