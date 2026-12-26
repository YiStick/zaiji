/** @file 桌面端实底右键快捷上下文菜单（支持方向键导航、分组线与视口边界避障）。 */
import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { computeFloatingPosition } from "./floating-position.ts";
import { usePresence } from "./use-presence.ts";

/** 右键菜单单项或分割线定义。 */
export type ContextMenuEntry =
  | { readonly type: "divider"; readonly id: string }
  | {
      readonly type?: "item";
      readonly id: string;
      readonly label: ReactNode;
      readonly shortcut?: string;
      readonly danger?: boolean;
      readonly disabled?: boolean;
      readonly onSelect: () => void;
    };

/** ContextMenu 组件属性。 */
export interface ContextMenuProps {
  /** 是否显示菜单。 */
  readonly open: boolean;
  /** 触发屏幕坐标 { x, y }。 */
  readonly anchorPoint: { readonly x: number; readonly y: number };
  /** 关闭回调。 */
  readonly onClose: () => void;
  /** 菜单项列表。 */
  readonly items: readonly ContextMenuEntry[];
  /** 无障碍说明。 */
  readonly ariaLabel?: string;
}

/**
 * 渲染遵循桌面契约的实底右键菜单（--z-idx-popover: 600）。
 * @param props 开关、鼠标坐标与菜单项。
 * @returns Portal 菜单或 null。
 */
export function ContextMenu({
  open,
  anchorPoint,
  onClose,
  items,
  ariaLabel = "上下文快捷菜单",
}: ContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const [activeIndex, setActiveIndex] = useState(0);
  const { mounted, state } = usePresence(open, 140);
  const actionable = items.filter(
    (entry): entry is Exclude<ContextMenuEntry, { type: "divider" }> =>
      entry.type !== "divider" && !entry.disabled,
  );

  useEffect(() => {
    if (!open || typeof document === "undefined") return undefined;
    setActiveIndex(0);
    menuRef.current?.focus();
    const handleOutside = (e: MouseEvent): void => {
      if (!menuRef.current?.contains(e.target as Node)) onCloseRef.current();
    };
    const handleEsc = (e: KeyboardEvent | globalThis.KeyboardEvent): void => {
      if (e.key === "Escape") onCloseRef.current();
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEsc);
    };
  }, [open]);

  if (!mounted || typeof document === "undefined") return null;

  const pos = computeFloatingPosition({
    anchor: { left: anchorPoint.x, top: anchorPoint.y, width: 1, height: 1 },
    floating: { width: 200, height: Math.max(80, items.length * 34) },
    viewport: { width: window.innerWidth, height: window.innerHeight },
    placement: "bottom-start",
    offset: 2,
  });

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>): void => {
    if (actionable.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((idx) => (idx + 1) % actionable.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex(
        (idx) => (idx - 1 + actionable.length) % actionable.length,
      );
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      const target = actionable[activeIndex];
      if (target) {
        onClose();
        target.onSelect();
      }
    }
  };

  return createPortal(
    <div
      ref={menuRef}
      role="menu"
      aria-label={ariaLabel}
      tabIndex={-1}
      onKeyDown={handleKeyDown}
      className="z-floating-panel"
      data-state={state}
      style={{
        top: pos.top,
        left: pos.left,
        minWidth: 188,
        padding: 4,
        outline: "none",
      }}
    >
      {items.map((entry) => {
        if (entry.type === "divider") {
          return (
            <div
              key={entry.id}
              role="separator"
              style={{
                height: 1,
                margin: "4px 6px",
                background: "var(--z-border-subtle)",
              }}
            />
          );
        }
        const actIdx = actionable.findIndex((item) => item.id === entry.id);
        const focused = actIdx >= 0 && actIdx === activeIndex;
        return (
          <button
            key={entry.id}
            type="button"
            role="menuitem"
            disabled={entry.disabled}
            onMouseEnter={() => {
              if (actIdx >= 0) setActiveIndex(actIdx);
            }}
            onClick={() => {
              if (entry.disabled) return;
              onClose();
              entry.onSelect();
            }}
            style={{
              width: "100%",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
              padding: "6px 10px",
              border: 0,
              borderRadius: "var(--z-radius-ctrl)",
              background: focused ? "var(--z-bg-hover)" : "transparent",
              color: entry.danger ? "var(--z-danger-fg)" : "var(--z-text-1)",
              fontSize: "var(--z-type-control)",
              cursor: entry.disabled ? "not-allowed" : "pointer",
              opacity: entry.disabled ? 0.48 : 1,
              textAlign: "left",
            }}
          >
            <span>{entry.label}</span>
            {entry.shortcut && (
              <span
                style={{
                  fontSize: 11,
                  fontFamily: "var(--z-font-mono)",
                  color: "var(--z-text-3)",
                }}
              >
                {entry.shortcut}
              </span>
            )}
          </button>
        );
      })}
    </div>,
    document.body,
  );
}
