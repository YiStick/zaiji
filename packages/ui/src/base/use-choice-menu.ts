/** @file ChoiceMenu 的 Portal 定位、外部点击关闭、搜索聚焦与全键盘导航状态 Hook。 */
import {
  useCallback,
  useEffect,
  useState,
  type KeyboardEvent,
  type RefObject,
} from "react";
import {
  computeChoiceMenuCoords,
  type ChoiceOption,
} from "./choice-menu-helpers.ts";
import { useOverlayEscapeLayer } from "../common/overlay-stack.ts";

/** useChoiceMenuState 输入契约。 */
export interface UseChoiceMenuStateInput<T extends string> {
  readonly options: readonly ChoiceOption<T>[];
  readonly isDisabled: boolean;
  readonly searchable?: boolean;
  readonly maxHeight: number;
  readonly wrapRef: { readonly current: HTMLDivElement | null };
  readonly triggerRef: { readonly current: HTMLElement | null };
  readonly menuRef: { readonly current: HTMLDivElement | null };
  readonly searchInputRef?: RefObject<HTMLInputElement | null>;
  readonly onToggleOption: (option: ChoiceOption<T>) => void;
  readonly onResetSearch?: () => void;
}

/** 管理 ChoiceMenu 的开关、活动索引、固定视口坐标及键盘事件。 */
export function useChoiceMenuState<T extends string>({
  options,
  isDisabled,
  searchable = false,
  maxHeight,
  wrapRef,
  triggerRef,
  menuRef,
  searchInputRef,
  onToggleOption,
  onResetSearch,
}: UseChoiceMenuStateInput<T>) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [coords, setCoords] = useState({ top: 0, left: 0, width: 160 });
  /** 可搜索模式下按最大高度固定锚点估算，避免键入筛选时候选数骤减导致弹层上下跳动。 */
  const fixedOptionCount = searchable ? 0 : options.length;

  const syncPosition = useCallback((): void => {
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect) return;
    setCoords(
      computeChoiceMenuCoords({
        rect,
        maxHeight,
        optionCount: fixedOptionCount,
        searchable,
      }),
    );
  }, [fixedOptionCount, maxHeight, searchable, triggerRef]);

  useEffect(() => {
    if (isDisabled) setOpen(false);
  }, [isDisabled]);

  useOverlayEscapeLayer(open, () => {
    setOpen(false);
    (searchable ? searchInputRef?.current : triggerRef.current)?.focus();
  });

  useEffect(() => {
    if (!open) {
      onResetSearch?.();
      setActiveIndex(0);
      return undefined;
    }
    syncPosition();
    if (searchable) searchInputRef?.current?.focus();

    const handleOutside = (event: MouseEvent): void => {
      const target = event.target as Node;
      if (
        !wrapRef.current?.contains(target) &&
        !menuRef.current?.contains(target)
      ) {
        setOpen(false);
      }
    };
    const handleScroll = (event: Event): void => {
      if (
        event.target instanceof Node &&
        menuRef.current?.contains(event.target)
      ) {
        return;
      }
      syncPosition();
    };
    document.addEventListener("mousedown", handleOutside);
    window.addEventListener("resize", syncPosition);
    window.addEventListener("scroll", handleScroll, true);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      window.removeEventListener("resize", syncPosition);
      window.removeEventListener("scroll", handleScroll, true);
    };
  }, [
    open,
    searchable,
    syncPosition,
    wrapRef,
    menuRef,
    searchInputRef,
    onResetSearch,
  ]);

  const stepActive = (delta: 1 | -1): void => {
    const count = Math.max(1, options.length);
    setActiveIndex((idx) => (idx + delta + count) % count);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (isDisabled || event.target === searchInputRef?.current) return;
    if (
      !open &&
      (event.key === "ArrowDown" || event.key === "Enter" || event.key === " ")
    ) {
      event.preventDefault();
      setOpen(true);
      return;
    }
    if (!open) return;
    if (event.key === "Tab") {
      setOpen(false);
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      stepActive(1);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      stepActive(-1);
    } else if (event.key === "Home") {
      event.preventDefault();
      setActiveIndex(0);
    } else if (event.key === "End") {
      event.preventDefault();
      setActiveIndex(Math.max(0, options.length - 1));
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      const target = options[activeIndex];
      if (target) onToggleOption(target);
    }
  };

  /** 顶框搜索输入独立接管上下箭头、回车与 IME 组合态；Escape 交由全局 LIFO 浮层栈统一仲裁防击穿。 */
  const handleSearchKeyDown = (
    event: KeyboardEvent<HTMLInputElement>,
  ): void => {
    if (event.key === "Escape") return;
    event.stopPropagation();
    if (event.nativeEvent.isComposing) return;
    if (!open) {
      if (event.key === "ArrowDown" || event.key === "Enter") {
        event.preventDefault();
        setOpen(true);
      }
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      stepActive(1);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      stepActive(-1);
    } else if (event.key === "Enter") {
      event.preventDefault();
      const target = options[activeIndex];
      if (target) onToggleOption(target);
    } else if (event.key === "Tab") {
      setOpen(false);
    }
  };

  return {
    open,
    setOpen,
    activeIndex,
    setActiveIndex,
    coords,
    handleKeyDown,
    handleSearchKeyDown,
  };
}
