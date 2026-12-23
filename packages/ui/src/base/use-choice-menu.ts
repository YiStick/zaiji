/** @file ChoiceMenu 的 Portal 定位、外部点击关闭与全键盘导航状态 Hook。 */
import {
  useCallback,
  useEffect,
  useState,
  type KeyboardEvent,
  type RefObject,
} from "react";
import { computeFloatingPosition } from "../common/floating-position.ts";
import type { ChoiceOption } from "./choice-menu-list.tsx";

/** useChoiceMenuState 输入契约。 */
export interface UseChoiceMenuStateInput<T extends string> {
  readonly options: readonly ChoiceOption<T>[];
  readonly isDisabled: boolean;
  readonly maxHeight: number;
  readonly wrapRef: RefObject<HTMLDivElement | null>;
  readonly triggerRef: RefObject<HTMLButtonElement | null>;
  readonly menuRef: RefObject<HTMLDivElement | null>;
  readonly onToggleOption: (option: ChoiceOption<T>) => void;
}

/** 管理 ChoiceMenu 的开关、活动索引、固定视口坐标及键盘事件。 */
export function useChoiceMenuState<T extends string>({
  options,
  isDisabled,
  maxHeight,
  wrapRef,
  triggerRef,
  menuRef,
  onToggleOption,
}: UseChoiceMenuStateInput<T>) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [coords, setCoords] = useState({ top: 0, left: 0, width: 160 });

  const syncPosition = useCallback((): void => {
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const width = Math.max(rect.width, 160);
    const estHeight = Math.min(
      maxHeight,
      Math.max(84, options.length * 36 + 12),
    );
    const pos = computeFloatingPosition({
      anchor: {
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
      },
      floating: { width, height: estHeight },
      viewport: { width: window.innerWidth, height: window.innerHeight },
      placement: "bottom-start",
      offset: 4,
      edgePadding: 8,
    });
    setCoords({ top: pos.top, left: pos.left, width });
  }, [maxHeight, options.length, triggerRef]);

  useEffect(() => {
    if (isDisabled) setOpen(false);
  }, [isDisabled]);

  useEffect(() => {
    if (!open) return undefined;
    syncPosition();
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
    const handleEsc = (event: globalThis.KeyboardEvent): void => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      setOpen(false);
      triggerRef.current?.focus();
    };
    document.addEventListener("mousedown", handleOutside);
    window.addEventListener("resize", syncPosition);
    window.addEventListener("scroll", handleScroll, true);
    window.addEventListener("keydown", handleEsc, true);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      window.removeEventListener("resize", syncPosition);
      window.removeEventListener("scroll", handleScroll, true);
      window.removeEventListener("keydown", handleEsc, true);
    };
  }, [open, syncPosition, wrapRef, menuRef, triggerRef]);

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (isDisabled) return;
    if (
      !open &&
      (event.key === "ArrowDown" || event.key === "Enter" || event.key === " ")
    ) {
      event.preventDefault();
      setOpen(true);
      return;
    }
    if (!open) return;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
    } else if (event.key === "Tab") {
      setOpen(false);
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((idx) => (idx + 1) % Math.max(1, options.length));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex(
        (idx) =>
          (idx - 1 + Math.max(1, options.length)) % Math.max(1, options.length),
      );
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

  return { open, setOpen, activeIndex, setActiveIndex, coords, handleKeyDown };
}
