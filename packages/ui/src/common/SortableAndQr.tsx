/** @file 双模无障碍可排序列表 SortableList（Pointer Events FLIP + 浮空归位 + 键盘按钮）。 */
import type { ReactNode } from "react";
import { DragHandle } from "../base/Draggable.tsx";
import { IconButton } from "../base/IconButton.tsx";
import { SortableOverlay } from "./SortableOverlay.tsx";
import { usePointerSortable } from "./use-pointer-sortable.ts";

export { QrCodeCard, type QrCodeCardProps } from "./QrCodeCard.tsx";

/** SortableList 组件属性（同时支持 Pointer Events 拖拽与键盘上下移动按钮）。 */
export interface SortableListProps<Item> {
  readonly items: readonly Item[];
  readonly getKey: (item: Item) => string;
  readonly renderItem: (item: Item, index: number) => ReactNode;
  readonly onReorder: (nextItems: Item[]) => void;
  readonly ariaLabel?: string;
}

/** 移动数组指定索引元素至目标索引。 */
function moveItem<T>(arr: readonly T[], from: number, to: number): T[] {
  const copy = [...arr];
  const [picked] = copy.splice(from, 1);
  if (picked !== undefined) copy.splice(to, 0, picked);
  return copy;
}

/** 渲染支持原生指针拖拽 FLIP 让位、浮空归位与无障碍上移/下移控制的列表。 */
export function SortableList<Item>({
  items,
  getKey,
  renderItem,
  onReorder,
  ariaLabel = "可排序列表",
}: SortableListProps<Item>) {
  const itemIds = items.map(getKey);
  const { draggingId, overId, activeDrag, getHandleProps, getItemProps } =
    usePointerSortable({
      items: itemIds,
      onReorder: (sourceId, targetId) => {
        const fromIdx = items.findIndex((item) => getKey(item) === sourceId);
        const toIdx = items.findIndex((item) => getKey(item) === targetId);
        if (fromIdx !== -1 && toIdx !== -1 && fromIdx !== toIdx) {
          onReorder(moveItem(items, fromIdx, toIdx));
        }
      },
    });

  return (
    <>
      <ul
        aria-label={ariaLabel}
        style={{
          display: "flex",
          flexDirection: "column",
          gap: 8,
          listStyle: "none",
          margin: 0,
          padding: 0,
        }}
      >
        {items.map((item, idx) => {
          const key = getKey(item);
          const isDragging = draggingId === key;
          const isOver = overId === key && !isDragging;
          const itemProps = getItemProps(key);
          return (
            <li
              key={key}
              {...itemProps}
              className="z-sortable-item"
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 10,
                padding: "8px 12px",
                borderRadius: "var(--z-radius-recessed)",
                ...(isDragging
                  ? {}
                  : {
                      background: isOver
                        ? "var(--z-brand-soft-bg)"
                        : "var(--z-bg-surface)",
                      border: `1px solid ${isOver ? "var(--z-brand-primary)" : "var(--z-border-subtle)"}`,
                    }),
                ...itemProps.style,
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  minWidth: 0,
                  flex: 1,
                }}
              >
                <DragHandle {...getHandleProps(key)} />
                <div style={{ minWidth: 0, flex: 1 }}>
                  {renderItem(item, idx)}
                </div>
              </div>
              <div style={{ display: "inline-flex", gap: 4 }}>
                <IconButton
                  label="上移一项"
                  icon="chevron-up"
                  size="sm"
                  disabled={idx === 0}
                  onClick={() => onReorder(moveItem(items, idx, idx - 1))}
                />
                <IconButton
                  label="下移一项"
                  icon="chevron-down"
                  size="sm"
                  disabled={idx >= items.length - 1}
                  onClick={() => onReorder(moveItem(items, idx, idx + 1))}
                />
              </div>
            </li>
          );
        })}
      </ul>
      <SortableOverlay activeDrag={activeDrag}>
        {(id) => {
          const idx = items.findIndex((item) => getKey(item) === id);
          if (idx < 0) return null;
          return (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                height: "100%",
                padding: "8px 12px",
                borderRadius: "var(--z-radius-recessed)",
                background: "var(--z-bg-elevated)",
                border: "1px solid var(--z-brand-primary)",
                color: "var(--z-text-1)",
              }}
            >
              <DragHandle />
              <div style={{ minWidth: 0, flex: 1 }}>
                {renderItem(items[idx]!, idx)}
              </div>
            </div>
          );
        }}
      </SortableOverlay>
    </>
  );
}
