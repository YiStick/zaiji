/** @file 悬停与键盘聚焦即时显现的 Portal 视口定位轻量文字提示原语（--z-idx-tooltip: 700）。 */
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";

/** Tooltip 组件属性。 */
export interface TooltipProps {
  /** 提示浮层内容（为空时不渲染弹层）。 */
  readonly content: ReactNode;
  /** 首选弹出方位，默认 'top'。 */
  readonly placement?: "top" | "bottom" | "right";
  /** 触发容器是否占满父容器宽度（用于折叠侧栏满宽按钮避免收缩左偏），默认 false。 */
  readonly fullWidth?: boolean;
  /** 触发子节点。 */
  readonly children: ReactNode;
}

/** 视口防溢出安全边距（像素）。 */
const EDGE_MARGIN_PX = 8;
/** 右侧弹出提示与触发元素的水平间距（避开侧栏 8px 内边距与 1px 右边框并保留 5px 呼吸间距）。 */
const RIGHT_GAP_PX = 14;

/** 将坐标夹取在 [min, max] 区间内。 */
function clampCoord(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/** 根据触发器矩形、浮层尺寸与首选方位计算视口内 fixed 坐标。 */
function computeTooltipCoords(
  triggerRect: DOMRect,
  panelWidth: number,
  panelHeight: number,
  placement: "top" | "bottom" | "right",
): { readonly top: number; readonly left: number } {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const maxLeft = Math.max(EDGE_MARGIN_PX, vw - panelWidth - EDGE_MARGIN_PX);
  const maxTop = Math.max(EDGE_MARGIN_PX, vh - panelHeight - EDGE_MARGIN_PX);

  if (placement === "right") {
    const rightLeft = triggerRect.right + RIGHT_GAP_PX;
    const leftFallback = triggerRect.left - RIGHT_GAP_PX - panelWidth;
    const rawLeft =
      panelWidth > 0 &&
      rightLeft + panelWidth > vw - EDGE_MARGIN_PX &&
      leftFallback >= EDGE_MARGIN_PX
        ? leftFallback
        : rightLeft;
    const rawTop = triggerRect.top + triggerRect.height / 2 - panelHeight / 2;
    return {
      left: Math.round(clampCoord(rawLeft, EDGE_MARGIN_PX, maxLeft)),
      top: Math.round(clampCoord(rawTop, EDGE_MARGIN_PX, maxTop)),
    };
  }

  const rawLeft = triggerRect.left + triggerRect.width / 2 - panelWidth / 2;
  const topAbove = triggerRect.top - 6 - panelHeight;
  const topBelow = triggerRect.bottom + 6;
  const rawTop =
    placement === "bottom"
      ? topBelow + panelHeight > vh - EDGE_MARGIN_PX &&
        topAbove >= EDGE_MARGIN_PX
        ? topAbove
        : topBelow
      : topAbove < EDGE_MARGIN_PX &&
          topBelow + panelHeight <= vh - EDGE_MARGIN_PX
        ? topBelow
        : topAbove;

  return {
    left: Math.round(clampCoord(rawLeft, EDGE_MARGIN_PX, maxLeft)),
    top: Math.round(clampCoord(rawTop, EDGE_MARGIN_PX, maxTop)),
  };
}

/**
 * 渲染通过 Portal 挂载至 document.body 的轻量文字提示框，彻底避免被侧栏 overflow 裁切。
 * @param props 提示内容、方位、满宽模式与触发器。
 * @returns 包装后的触发容器与 Portal 提示弹层。
 */
export function Tooltip({
  content,
  placement = "top",
  fullWidth = false,
  children,
}: TooltipProps) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{
    readonly top: number;
    readonly left: number;
  }>({ top: -9999, left: -9999 });
  const triggerRef = useRef<HTMLSpanElement>(null);
  const panelRef = useRef<HTMLSpanElement>(null);
  const tipId = useId();

  const updatePosition = useCallback((): void => {
    const triggerEl = triggerRef.current;
    if (!triggerEl) return;
    const rect = triggerEl.getBoundingClientRect();
    const panelRect = panelRef.current?.getBoundingClientRect();
    setCoords(
      computeTooltipCoords(
        rect,
        panelRect?.width ?? 0,
        panelRect?.height ?? 0,
        placement,
      ),
    );
  }, [placement]);

  useLayoutEffect(() => {
    if (!open) return undefined;
    updatePosition();
    return undefined;
  }, [open, content, updatePosition]);

  useEffect(() => {
    if (!open) return undefined;
    const handleScroll = (): void => setOpen(false);
    window.addEventListener("scroll", handleScroll, true);
    window.addEventListener("resize", updatePosition);
    return () => {
      window.removeEventListener("scroll", handleScroll, true);
      window.removeEventListener("resize", updatePosition);
    };
  }, [open, updatePosition]);

  if (!content) return <>{children}</>;

  return (
    <>
      <span
        ref={triggerRef}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        aria-describedby={open ? tipId : undefined}
        style={
          fullWidth
            ? { display: "flex", width: "100%" }
            : { display: "inline-flex" }
        }
      >
        {children}
      </span>
      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <span
            ref={panelRef}
            id={tipId}
            role="tooltip"
            data-placement={placement}
            className="z-tooltip-panel"
            style={{
              position: "fixed",
              top: coords.top,
              left: coords.left,
              zIndex: "var(--z-idx-tooltip)",
              padding: "5px 9px",
              borderRadius: "var(--z-radius-ctrl)",
              background: "var(--z-bg-overlay)",
              color: "var(--z-text-1)",
              border: "1px solid var(--z-border-default)",
              boxShadow: "var(--z-shadow-overlay)",
              fontSize: "var(--z-type-meta)",
              whiteSpace: "nowrap",
              pointerEvents: "none",
            }}
          >
            {content}
          </span>,
          document.body,
        )}
    </>
  );
}
