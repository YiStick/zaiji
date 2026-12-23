/** @file Popover 的视口定位、外部点击、Escape 拦截与滚动响应 Hook。 */
import { useEffect, useState, type RefObject } from "react";
import {
  computeFloatingPosition,
  type FloatingPlacement,
  type RectBox,
} from "./floating-position.ts";

/** usePopoverPosition 输入契约。 */
export interface UsePopoverPositionInput {
  readonly isOpen: boolean;
  readonly anchorRect?: RectBox | null;
  readonly anchorRef: RefObject<HTMLSpanElement | null>;
  readonly panelRef: RefObject<HTMLDivElement | null>;
  readonly placement: FloatingPlacement;
  readonly safeLeftInset: number;
  readonly maxWidth: number;
  readonly dismissOnScroll: boolean;
  /** Esc 恢复焦点至触发器前调用，用于抑制 hover 模式因归还焦点立刻重开。 */
  readonly onBeforeFocusRestore?: () => void;
  readonly onRequestClose: () => void;
}

const FOCUSABLE_TRIGGER_SELECTOR =
  'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

/** 计算并持续同步 Popover 固定坐标，同时处理外部点击、Escape 焦点恢复与滚动关闭。 */
export function usePopoverPosition({
  isOpen,
  anchorRect,
  anchorRef,
  panelRef,
  placement,
  safeLeftInset,
  maxWidth,
  dismissOnScroll,
  onBeforeFocusRestore,
  onRequestClose,
}: UsePopoverPositionInput): { readonly top: number; readonly left: number } {
  const [coords, setCoords] = useState<{ top: number; left: number }>({
    top: 0,
    left: 0,
  });

  useEffect(() => {
    if (!isOpen) return undefined;
    const syncPos = (): void => {
      const box = anchorRect ?? anchorRef.current?.getBoundingClientRect();
      if (!box) return;
      const panelEl = panelRef.current;
      const pos = computeFloatingPosition({
        anchor: {
          left: box.left,
          top: box.top,
          width: box.width,
          height: box.height,
        },
        floating: {
          width: panelEl?.offsetWidth || Math.min(maxWidth, 320),
          height: panelEl?.offsetHeight || 120,
        },
        viewport: { width: window.innerWidth, height: window.innerHeight },
        placement,
        safeLeftInset,
      });
      setCoords({ top: pos.top, left: pos.left });
    };

    syncPos();
    const handleOutside = (e: MouseEvent): void => {
      const target = e.target as Node;
      if (
        !anchorRef.current?.contains(target) &&
        !panelRef.current?.contains(target)
      ) {
        onRequestClose();
      }
    };
    const handleEsc = (e: KeyboardEvent): void => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        if (
          document.activeElement instanceof Node &&
          panelRef.current?.contains(document.activeElement)
        ) {
          const target =
            anchorRef.current?.querySelector<HTMLElement>(
              FOCUSABLE_TRIGGER_SELECTOR,
            ) ?? anchorRef.current;
          onBeforeFocusRestore?.();
          target?.focus();
        }
        onRequestClose();
      }
    };
    const handleScroll = (e: Event): void => {
      if (e.target instanceof Node && panelRef.current?.contains(e.target)) {
        return;
      }
      if (dismissOnScroll) onRequestClose();
      else syncPos();
    };

    window.addEventListener("resize", syncPos);
    window.addEventListener("scroll", handleScroll, true);
    document.addEventListener("mousedown", handleOutside);
    window.addEventListener("keydown", handleEsc, true);
    return () => {
      window.removeEventListener("resize", syncPos);
      window.removeEventListener("scroll", handleScroll, true);
      document.removeEventListener("mousedown", handleOutside);
      window.removeEventListener("keydown", handleEsc, true);
    };
  }, [
    isOpen,
    anchorRect,
    anchorRef,
    panelRef,
    placement,
    safeLeftInset,
    maxWidth,
    dismissOnScroll,
    onBeforeFocusRestore,
    onRequestClose,
  ]);

  return coords;
}
