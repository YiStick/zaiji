/** @file 管理虚拟定位页全屏地图上的搜索与右侧应用浮层显隐：主内容区 < 1040px 自动走按钮互斥触发，≥ 1040px 默认展开且可随时折叠。 */
import { useCallback, useEffect, useLayoutEffect, useState, type RefObject } from 'react';

/** 紧凑态切换阈值：主内容区宽度小于 1040px（覆盖 960×620 与中等窗口）时默认收起浮层、由顶条按钮触发。 */
export const LOCATION_COMPACT_THRESHOLD_PX = 1040;

/** 浮层面板显隐状态与操作契约。 */
export interface LocationPanelsState {
  /** 当前是否处于紧凑态（< 1040px）。 */
  readonly isCompact: boolean;
  /** 左上角搜索与 LBS 浮层是否展开。 */
  readonly searchOpen: boolean;
  /** 右侧「应用到游戏」浮层是否展开。 */
  readonly applyOpen: boolean;
  /** 切换搜索浮层显隐（紧凑态下与右侧应用浮层互斥）。 */
  readonly toggleSearch: () => void;
  /** 切换右侧应用浮层显隐（紧凑态下与搜索浮层互斥）。 */
  readonly toggleApply: () => void;
  /** 收起搜索浮层。 */
  readonly closeSearch: () => void;
  /** 收起右侧应用浮层。 */
  readonly closeApply: () => void;
  /** 选中地点或点击地图后：紧凑态自动收起搜索浮层，避免遮挡落点视野。 */
  readonly handleMapFocus: () => void;
}

/**
 * 监听地图舞台实际宽度并管理搜索/应用浮层的响应式显隐策略。
 * 未测量到宽度（如 jsdom 单测初始渲染）时保持宽屏默认展开，避免破坏常规交互与无障碍可达性。
 * @param stageRef 地图舞台容器引用。
 * @returns 当前是否紧凑态、两面板展开态及切换回调。
 */
export function useLocationPanels(stageRef: RefObject<HTMLDivElement | null>): LocationPanelsState {
  const [isCompact, setIsCompact] = useState(false);
  const [searchOpen, setSearchOpen] = useState(true);
  const [applyOpen, setApplyOpen] = useState(true);

  const syncWidth = useCallback((width: number) => {
    if (width <= 0) return;
    const nextCompact = width < LOCATION_COMPACT_THRESHOLD_PX;
    setIsCompact((prev) => {
      if (prev === nextCompact) return prev;
      setSearchOpen(!nextCompact);
      setApplyOpen(!nextCompact);
      return nextCompact;
    });
  }, []);

  useLayoutEffect(() => {
    const node = stageRef.current;
    if (!node) return;
    syncWidth(node.clientWidth);
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      syncWidth(entry ? entry.contentRect.width : node.clientWidth);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [stageRef, syncWidth]);

  useEffect(() => {
    if (!isCompact || (!searchOpen && !applyOpen)) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setSearchOpen(false);
      setApplyOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isCompact, searchOpen, applyOpen]);

  const toggleSearch = useCallback(() => {
    setSearchOpen((prev) => {
      const next = !prev;
      if (isCompact && next) setApplyOpen(false);
      return next;
    });
  }, [isCompact]);

  const toggleApply = useCallback(() => {
    setApplyOpen((prev) => {
      const next = !prev;
      if (isCompact && next) setSearchOpen(false);
      return next;
    });
  }, [isCompact]);

  const closeSearch = useCallback(() => setSearchOpen(false), []);
  const closeApply = useCallback(() => setApplyOpen(false), []);
  const handleMapFocus = useCallback(() => {
    if (isCompact) setSearchOpen(false);
  }, [isCompact]);

  return {
    isCompact,
    searchOpen,
    applyOpen,
    toggleSearch,
    toggleApply,
    closeSearch,
    closeApply,
    handleMapFocus,
  };
}
