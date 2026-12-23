/** @file 指针拖拽排序脱离文档流的浮空跟随与 180ms Drop Settle 归位层 SortableOverlay。 */
import type { CSSProperties, ReactNode } from "react";
import { createPortal } from "react-dom";
import type { PointerSortableActiveDrag } from "./pointer-sortable-types.ts";

/** SortableOverlay 浮空拖拽跟随层属性。 */
export interface SortableOverlayProps {
  /** 来自 usePointerSortable 的实时拖拽快照，为 null 时不挂载。 */
  readonly activeDrag: PointerSortableActiveDrag | null;
  /** 渲染浮空视觉镜像（严禁渲染 data-sort-id 或真实可交互 checkbox）。 */
  readonly children: ReactNode | ((id: string) => ReactNode);
  /** 附加浮空层类名。 */
  readonly className?: string;
  /** 附加浮空层样式（不得覆盖定位与 pointerEvents: none）。 */
  readonly style?: CSSProperties;
}

/**
 * 通过 Portal 渲染随指针实时浮空移动并在松手时执行 180ms Drop Settle 归位的视觉镜像层。
 * @param props activeDrag 快照与只读镜像渲染内容。
 * @returns 挂载于 document.body 的浮空层节点或 null。
 */
export function SortableOverlay({
  activeDrag,
  children,
  className,
  style,
}: SortableOverlayProps) {
  if (!activeDrag || typeof document === "undefined") return null;

  const { id, initialRect, deltaX, deltaY, phase, settleTargetRect } =
    activeDrag;
  const isSettling = phase === "settling";
  const targetRect = settleTargetRect ?? initialRect;
  const tx = isSettling ? targetRect.left - initialRect.left : deltaX;
  const ty = isSettling ? targetRect.top - initialRect.top : deltaY;
  const transform = isSettling
    ? `translate3d(${tx}px, ${ty}px, 0) scale(1)`
    : `translate3d(${tx}px, ${ty}px, 0) scale(1.02)`;

  const content = typeof children === "function" ? children(id) : children;

  return createPortal(
    <div
      aria-hidden="true"
      data-drag-phase={phase}
      className={
        className ? `z-sortable-overlay ${className}` : "z-sortable-overlay"
      }
      style={{
        ...style,
        position: "fixed",
        left: initialRect.left,
        top: initialRect.top,
        width: initialRect.width > 0 ? initialRect.width : undefined,
        height: initialRect.height > 0 ? initialRect.height : undefined,
        margin: 0,
        pointerEvents: "none",
        zIndex: "var(--z-idx-popover)",
        boxShadow: "var(--z-shadow-overlay)",
        transform,
        transition: isSettling
          ? "transform 180ms var(--z-ease-enter), opacity 180ms var(--z-ease-exit)"
          : "none",
      }}
    >
      {content}
    </div>,
    document.body,
  );
}
