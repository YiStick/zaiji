/** @file NavFlyoutMenu 的视口定位、Escape/外部点击/页面滚动关闭与尺寸监听 Hook。 */
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useState,
  type RefObject,
} from "react";

/** 浮层相对触发按钮右侧的水平间距（像素，与 Tooltip 右侧间距统一，避开侧栏内边距与右边框）。 */
const FLYOUT_GAP_PX = 14;
/** 视口上下左右防溢出安全边距（像素）。 */
const EDGE_MARGIN_PX = 8;

/** useNavFlyoutPosition 输入参数。 */
export interface UseNavFlyoutPositionInput {
  /** 浮层是否展开。 */
  readonly open: boolean;
  /** 子项数量（数量变更时重算视口夹取位置）。 */
  readonly itemCount: number;
  /** 触发容器引用。 */
  readonly triggerRef: RefObject<HTMLDivElement | null>;
  /** 浮层面板引用。 */
  readonly panelRef: RefObject<HTMLDivElement | null>;
  /** 请求关闭浮层回调。 */
  readonly onRequestClose: () => void;
}

/** 将数值限制在 [min, max] 区间内。 */
function clampCoord(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * 计算并维护折叠态浮层子菜单的右侧视口固定坐标，同时挂载 Escape、外部点击、页面滚动与窗口缩放监听。
 * @param input 展开态、条目数、容器引用与关闭回调。
 * @returns 浮层固定坐标 { top, left }。
 */
export function useNavFlyoutPosition({
  open,
  itemCount,
  triggerRef,
  panelRef,
  onRequestClose,
}: UseNavFlyoutPositionInput): { readonly top: number; readonly left: number } {
  const [coords, setCoords] = useState<{
    readonly top: number;
    readonly left: number;
  }>({ top: -9999, left: -9999 });

  const updatePosition = useCallback((): void => {
    const triggerEl = triggerRef.current;
    if (!triggerEl) return;
    const rect = triggerEl.getBoundingClientRect();
    const panelRect = panelRef.current?.getBoundingClientRect();
    const panelW = panelRect?.width ?? 0;
    const panelH = panelRect?.height ?? 0;
    const maxLeft = Math.max(
      EDGE_MARGIN_PX,
      window.innerWidth - panelW - EDGE_MARGIN_PX,
    );
    const maxTop = Math.max(
      EDGE_MARGIN_PX,
      window.innerHeight - panelH - EDGE_MARGIN_PX,
    );
    setCoords({
      left: Math.round(
        clampCoord(rect.right + FLYOUT_GAP_PX, EDGE_MARGIN_PX, maxLeft),
      ),
      top: Math.round(clampCoord(rect.top, EDGE_MARGIN_PX, maxTop)),
    });
  }, [triggerRef, panelRef]);

  useLayoutEffect(() => {
    if (!open) return undefined;
    updatePosition();
    return undefined;
  }, [open, itemCount, updatePosition]);

  useEffect(() => {
    if (!open) return undefined;

    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onRequestClose();
      }
    };

    const handleOutsideClick = (event: MouseEvent): void => {
      const target = event.target as Node | null;
      if (
        target &&
        !triggerRef.current?.contains(target) &&
        !panelRef.current?.contains(target)
      ) {
        onRequestClose();
      }
    };

    const handleScroll = (event: Event): void => {
      if (
        event.target instanceof Node &&
        panelRef.current?.contains(event.target)
      ) {
        return;
      }
      onRequestClose();
    };

    window.addEventListener("keydown", handleKeyDown, true);
    document.addEventListener("mousedown", handleOutsideClick);
    window.addEventListener("scroll", handleScroll, true);
    window.addEventListener("resize", updatePosition);
    return () => {
      window.removeEventListener("keydown", handleKeyDown, true);
      document.removeEventListener("mousedown", handleOutsideClick);
      window.removeEventListener("scroll", handleScroll, true);
      window.removeEventListener("resize", updatePosition);
    };
  }, [open, triggerRef, panelRef, onRequestClose, updatePosition]);

  return coords;
}
