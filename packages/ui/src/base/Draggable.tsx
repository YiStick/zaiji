/** @file 原子拖拽原语：DraggableBox 自由拖移块、DropZone 放置槽与 DragHandle 抓手。 */
import {
  useState,
  type DragEvent,
  type HTMLAttributes,
  type ReactNode,
  type Ref,
} from "react";
import { UiIcon } from "../icons/UiIcon.tsx";

/** DragHandle 拖拽抓手属性（默认透传指针事件与 React 19 ref）。 */
export interface DragHandleProps extends HTMLAttributes<HTMLSpanElement> {
  /** React 19 原生抓手元素引用透传。 */
  readonly ref?: Ref<HTMLSpanElement>;
  /** 抓手无障碍说明与悬停提示文案。 */
  readonly label?: string;
  /** 可选排序抓手数据标识（兼容 usePointerSortable().getHandleProps 透传）。 */
  readonly "data-sort-handle"?: string;
}

/**
 * 渲染标准六点矩阵拖拽抓手图标（默认禁用触控滚动与文本选中，兼容 Pointer Events 拖拽）。
 * @param props 抓手属性，支持透传 onPointerDown/onPointerMove/onPointerUp/onPointerCancel 与 ref。
 * @returns 拖拽抓手 span 元素。
 */
export function DragHandle({
  ref,
  label = "按住拖拽调整顺序",
  className,
  style,
  ...rest
}: DragHandleProps) {
  return (
    <span
      ref={ref}
      role="img"
      aria-label={label}
      title={label}
      className={className}
      style={{
        display: "inline-flex",
        alignItems: "center",
        color: "var(--z-text-3)",
        cursor: "grab",
        touchAction: "none",
        userSelect: "none",
        ...style,
      }}
      {...rest}
    >
      <UiIcon name="grip-vertical" size="sm" />
    </span>
  );
}

/** DraggableBox 原子可拖拽容器属性。 */
export interface DraggableBoxProps {
  /** 写入 DataTransfer 的载荷标识。 */
  readonly dragId: string;
  /** 是否允许拖拽，默认 true。 */
  readonly enabled?: boolean;
  /** 拖拽开始回调。 */
  readonly onDragStartId?: (dragId: string) => void;
  /** 拖拽结束回调。 */
  readonly onDragEndId?: (dragId: string) => void;
  readonly className?: string;
  readonly children: ReactNode;
}

/** 渲染支持原生 HTML5 Drag 的轻量原子拖拽盒。 */
export function DraggableBox({
  dragId,
  enabled = true,
  onDragStartId,
  onDragEndId,
  className,
  children,
}: DraggableBoxProps) {
  const [dragging, setDragging] = useState(false);

  const handleDragStart = (e: DragEvent<HTMLDivElement>): void => {
    if (!enabled) return;
    e.dataTransfer.setData("text/plain", dragId);
    e.dataTransfer.effectAllowed = "move";
    setDragging(true);
    onDragStartId?.(dragId);
  };

  return (
    <div
      draggable={enabled}
      onDragStart={handleDragStart}
      onDragEnd={() => {
        setDragging(false);
        onDragEndId?.(dragId);
      }}
      className={className}
      style={{
        opacity: dragging ? 0.55 : 1,
        cursor: enabled ? "grab" : "default",
      }}
    >
      {children}
    </div>
  );
}

/** DropZone 原子放置目标区属性。 */
export interface DropZoneProps {
  /** 接收到拖拽载荷时的回调。 */
  readonly onDropId: (dragId: string) => void;
  readonly ariaLabel?: string;
  readonly className?: string;
  readonly children: ReactNode;
}

/** 渲染带悬停高亮描边的原子放置目标槽。 */
export function DropZone({
  onDropId,
  ariaLabel,
  className,
  children,
}: DropZoneProps) {
  const [over, setOver] = useState(false);

  return (
    <div
      aria-label={ariaLabel}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const id = e.dataTransfer.getData("text/plain");
        if (id) onDropId(id);
      }}
      className={className}
      style={{
        borderRadius: "var(--z-radius-recessed)",
        border: `1.5px dashed ${over ? "var(--z-brand-primary)" : "var(--z-border-default)"}`,
        background: over ? "var(--z-brand-soft-bg)" : "var(--z-bg-recessed)",
        padding: "var(--z-pad-recessed)",
        transition: "border-color var(--z-dur-fast) var(--z-ease-standard)",
      }}
    >
      {children}
    </div>
  );
}
