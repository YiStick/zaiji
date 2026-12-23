/** @file 支持 Ctrl+K 全局唤起浮层与内联面板双模式的检索组件 CommandSearch。 */
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { IconButton } from "../base/IconButton.tsx";
import { Kbd } from "../base/Kbd.tsx";
import { UiIcon } from "../icons/UiIcon.tsx";
import {
  CommandSearchPanel,
  type CommandSearchItem,
} from "./command-search-panel.tsx";
import { useDialogExitGhost } from "./dialog-exit-ghost.ts";
import { useDialogOrigin, type DialogOriginPoint } from "./dialog-origin.ts";
import { usePresence } from "./use-presence.ts";

export {
  CommandSearchPanel,
  filterCommandSearchItems,
  splitHighlightSegments,
  type CommandSearchItem,
  type CommandSearchPanelProps,
} from "./command-search-panel.tsx";

/** CommandSearch 展示形态：触发式模态面板 vs 页内嵌入式检索器。 */
export type CommandSearchMode = "palette" | "inline";

/** CommandSearch 组件属性。 */
export interface CommandSearchProps {
  readonly items: readonly CommandSearchItem[];
  readonly onSelect: (item: CommandSearchItem) => void;
  readonly mode?: CommandSearchMode;
  readonly placeholder?: string;
  readonly triggerLabel?: string;
  readonly shortcutKeys?: readonly string[];
  /** 是否注册全局 Ctrl+K / Cmd+K 快捷键唤起（仅 palette 模式生效）。 */
  readonly enableGlobalShortcut?: boolean;
  readonly open?: boolean;
  readonly onOpenChange?: (nextOpen: boolean) => void;
  readonly maxResults?: number;
  /** 可选显式触发源点（仅 palette 模式生效）。 */
  readonly originPoint?: DialogOriginPoint | null;
}

/** 渲染支持快捷键全局唤起、分组筛选、关键词高亮与全键盘导航的搜索组件。 */
export function CommandSearch({
  items,
  onSelect,
  mode = "palette",
  placeholder,
  triggerLabel = "搜索组件或路由…",
  shortcutKeys = ["Ctrl", "K"],
  enableGlobalShortcut = false,
  open: controlledOpen,
  onOpenChange,
  maxResults,
  originPoint,
}: CommandSearchProps) {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const titleId = useId();
  const wrapperRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const isOpen = controlledOpen ?? uncontrolledOpen;
  const paletteOpen = mode === "palette" && isOpen;
  const { mounted, state } = usePresence(paletteOpen, 240);
  useDialogOrigin(panelRef, paletteOpen, originPoint);
  useDialogExitGhost(wrapperRef, paletteOpen, 200);

  const setOpen = (next: boolean): void => {
    if (controlledOpen === undefined) {
      setUncontrolledOpen(next);
    }
    onOpenChange?.(next);
  };

  useEffect(() => {
    if (mode !== "palette" || !enableGlobalShortcut) return undefined;
    const handleKey = (e: KeyboardEvent): void => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen(!isOpen);
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  });

  if (mode === "inline") {
    return (
      <CommandSearchPanel
        items={items}
        onSelect={onSelect}
        placeholder={placeholder}
        maxResults={maxResults}
      />
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={triggerLabel}
        className="z-focusable"
        style={{
          height: 32,
          padding: "0 10px",
          borderRadius: "var(--z-radius-ctrl)",
          border: "1px solid var(--z-border-default)",
          background: "var(--z-bg-surface)",
          color: "var(--z-text-2)",
          display: "inline-flex",
          alignItems: "center",
          gap: 8,
          fontSize: "var(--z-type-control)",
          cursor: "pointer",
          maxWidth: "100%",
        }}
      >
        <UiIcon name="search" size="sm" />
        <span
          style={{
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          {triggerLabel}
        </span>
        {shortcutKeys.length > 0 && <Kbd keys={shortcutKeys} />}
      </button>

      {mounted &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={wrapperRef}
            style={{
              position: "fixed",
              inset: 0,
              zIndex: "var(--z-idx-dialog)",
              display: "grid",
              placeItems: "start center",
              padding: "8vh 16px 16px",
            }}
          >
            <div
              className="z-backdrop"
              data-state={state}
              aria-hidden="true"
              onClick={() => setOpen(false)}
            />
            <div
              ref={panelRef}
              role="dialog"
              aria-modal="true"
              aria-labelledby={titleId}
              className="z-dialog-panel"
              data-state={state}
              style={{
                width: "min(580px, calc(100vw - 32px))",
                padding: 16,
                gap: 10,
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                }}
              >
                <strong id={titleId} style={{ fontSize: "var(--z-type-card)" }}>
                  快速检索与跳转
                </strong>
                <IconButton
                  label="关闭搜索面板"
                  icon="close"
                  size="sm"
                  onClick={() => setOpen(false)}
                />
              </div>
              <CommandSearchPanel
                items={items}
                placeholder={placeholder}
                autoFocus
                maxResults={maxResults}
                onRequestClose={() => setOpen(false)}
                onSelect={(item) => {
                  onSelect(item);
                  setOpen(false);
                }}
              />
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
