/** @file 边界自适应实底气泡浮层 Popover（支持 click/hover 触发与外部虚拟锚点定位）。 */
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FocusEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import type { FloatingPlacement, RectBox } from "./floating-position.ts";
import { usePopoverPosition } from "./use-popover.ts";
import { usePresence } from "./use-presence.ts";

/** Popover 组件属性。 */
export interface PopoverProps {
  /** 受控展开态（省略则使用内部触发态）。 */
  readonly open?: boolean;
  /** 展开态变更回调。 */
  readonly onOpenChange?: (next: boolean) => void;
  /** 触发方式：'click' 点击切换（默认）或 'hover' 悬停/聚焦富提示。 */
  readonly triggerMode?: "click" | "hover";
  /** 可访问语义角色（hover 富提示推荐 'tooltip'，自动切至 --z-idx-tooltip）。 */
  readonly role?: "dialog" | "tooltip";
  /** 首选弹出方位，默认 'bottom'。 */
  readonly placement?: FloatingPlacement;
  /** 左侧安全避让宽度（如侧边栏宽），默认 0。 */
  readonly safeLeftInset?: number;
  /** 浮层最大像素宽度，默认 320。 */
  readonly maxWidth?: number;
  /** 可选最大高度（溢出内部滚动）。 */
  readonly maxHeight?: number;
  /** 浮层内边距模式：'default'（12px）或 'none'（自定义菜单/卡片）。 */
  readonly padding?: "default" | "none";
  /** 外部虚拟锚点矩形（省略 trigger 时使用受控锚点定位，如甘特条鼠标 X 坐标）。 */
  readonly anchorRect?: RectBox | null;
  /** 页面滚动时是否自动关闭（浮层内部滚动不关闭），默认 false。 */
  readonly dismissOnScroll?: boolean;
  /** 可选浮层 DOM id（供 aria-describedby 关联）。 */
  readonly id?: string;
  /** 可选附加浮层类名。 */
  readonly className?: string;
  /** 触发容器是否占满父容器宽度（用于满宽卡片按钮防收缩左偏），默认 false。 */
  readonly fullWidth?: boolean;
  /** 触发元素节点（提供 anchorRect 时可省略）。 */
  readonly trigger?: ReactNode;
  /** 浮层卡片内容。 */
  readonly content: ReactNode;
}

/** 渲染高于 Dialog(500) 的自适应气泡浮层（click 模式 600 / tooltip 模式 700）。 */
export function Popover({
  open,
  onOpenChange,
  triggerMode = "click",
  role,
  placement = "bottom",
  safeLeftInset = 0,
  maxWidth = 320,
  maxHeight,
  padding = "default",
  anchorRect,
  dismissOnScroll = false,
  id,
  className,
  fullWidth = false,
  trigger,
  content,
}: PopoverProps) {
  const [internalOpen, setInternalOpen] = useState(false);
  const isOpen = open ?? internalOpen;
  const { mounted, state } = usePresence(isOpen, 140);
  const anchorRef = useRef<HTMLSpanElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const hoverCloseTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  /** 区分指针按下触发的聚焦与键盘聚焦，防止点击未聚焦触发器时 focus 先开、click 再关。 */
  const pointerFocusRef = useRef(false);

  const isControlled = open !== undefined;
  const onOpenChangeRef = useRef(onOpenChange);
  onOpenChangeRef.current = onOpenChange;
  const setOpenState = useCallback(
    (next: boolean): void => {
      if (!isControlled) setInternalOpen(next);
      onOpenChangeRef.current?.(next);
    },
    [isControlled],
  );
  const handleRequestClose = useCallback((): void => {
    setOpenState(false);
  }, [setOpenState]);
  const handleBeforeFocusRestore = useCallback((): void => {
    pointerFocusRef.current = true;
  }, []);

  const clearHoverTimer = (): void => {
    if (hoverCloseTimer.current !== undefined) {
      clearTimeout(hoverCloseTimer.current);
      hoverCloseTimer.current = undefined;
    }
  };
  const openOnHover = (): void => {
    clearHoverTimer();
    setOpenState(true);
  };
  const closeOnHoverDelayed = (): void => {
    clearHoverTimer();
    hoverCloseTimer.current = setTimeout(() => setOpenState(false), 120);
  };

  useEffect(() => () => clearHoverTimer(), []);

  const coords = usePopoverPosition({
    isOpen,
    anchorRect,
    anchorRef,
    panelRef,
    placement,
    safeLeftInset,
    maxWidth,
    dismissOnScroll,
    onBeforeFocusRestore: handleBeforeFocusRestore,
    onRequestClose: handleRequestClose,
  });

  const isHover = triggerMode === "hover";
  const panelClass = className
    ? `z-floating-panel ${className}`
    : "z-floating-panel";

  const triggerHandlers = isHover
    ? {
        onClick: () => {
          pointerFocusRef.current = false;
        },
        onPointerDown: () => {
          pointerFocusRef.current = true;
        },
        onMouseDown: () => {
          pointerFocusRef.current = true;
        },
        onMouseEnter: openOnHover,
        onMouseLeave: closeOnHoverDelayed,
        onFocus: () => {
          if (pointerFocusRef.current) {
            pointerFocusRef.current = false;
            return;
          }
          openOnHover();
        },
        onBlur: (event: FocusEvent<HTMLSpanElement>) => {
          pointerFocusRef.current = false;
          if (
            event.relatedTarget instanceof Node &&
            panelRef.current?.contains(event.relatedTarget)
          ) {
            return;
          }
          setOpenState(false);
        },
      }
    : {
        onClick: () => setOpenState(!isOpen),
      };

  return (
    <>
      {trigger !== undefined && (
        <span
          ref={anchorRef}
          {...triggerHandlers}
          data-full-width={fullWidth ? "true" : undefined}
          style={
            fullWidth
              ? { display: "flex", width: "100%", minWidth: 0 }
              : { display: "inline-flex" }
          }
        >
          {trigger}
        </span>
      )}
      {mounted &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={panelRef}
            id={id}
            role={role}
            className={panelClass}
            data-state={state}
            onMouseEnter={isHover ? clearHoverTimer : undefined}
            onMouseLeave={isHover ? closeOnHoverDelayed : undefined}
            style={{
              top: coords.top,
              left: coords.left,
              padding: padding === "none" ? 0 : 12,
              maxWidth,
              ...(maxHeight !== undefined
                ? { maxHeight, overflowY: "auto" as const }
                : {}),
            }}
          >
            {content}
          </div>,
          document.body,
        )}
    </>
  );
}
