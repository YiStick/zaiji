/** @file 桌面端和风扇形/径向快捷菜单 FanMenu（支持二级子扇面钻取、边缘避障与键盘导航）。 */
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { createPortal } from "react-dom";
import { FanMenuStage } from "./FanMenuStage.tsx";
import { computeFanLayout, type FanMenuItem } from "./fan-menu-geometry.ts";
import type { FanMenuProps } from "./fan-menu-types.ts";
import { useOverlayEscapeLayer } from "./overlay-stack.ts";

export type { FanMenuProps };

interface SubmenuFrame {
  readonly title: string;
  readonly items: readonly FanMenuItem[];
}

/** 查找首个未禁用扇叶索引；若全部禁用则返回 -1。 */
function findFirstEnabledIndex(list: readonly FanMenuItem[]): number {
  return list.findIndex((item) => !item.disabled);
}

/** 渲染桌面桌崽右键与环形呼出专用的扇形快捷菜单（--z-idx-popover: 600）。 */
export function FanMenu({
  open,
  anchorPoint,
  onClose,
  items,
  spread = "fan",
  radiusPx = 128,
  centerLabel = "收起",
  centerIcon,
  centerAvatar,
  inline = false,
  ariaLabel = "扇形快捷菜单",
}: FanMenuProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const [stackIds, setStackIds] = useState<readonly string[]>([]);
  const [activeIdx, setActiveIdx] = useState(0);

  const currentFrame = useMemo<SubmenuFrame | undefined>(() => {
    let list = items;
    let title: string | undefined;
    for (const id of stackIds) {
      const found = list.find((item) => item.id === id);
      if (!found?.children?.length) break;
      title = found.label;
      list = found.children;
    }
    return title !== undefined ? { title, items: list } : undefined;
  }, [items, stackIds]);
  const currentItems = currentFrame ? currentFrame.items : items;
  const resolvedActiveIdx =
    activeIdx >= 0 &&
    activeIdx < currentItems.length &&
    !currentItems[activeIdx]?.disabled
      ? activeIdx
      : findFirstEnabledIndex(currentItems);

  useOverlayEscapeLayer(open && !inline, onClose);

  useEffect(() => {
    if (!open) {
      setStackIds([]);
      setActiveIdx(0);
      return undefined;
    }
    setActiveIdx(0);
    if (inline || typeof document === "undefined") return undefined;
    rootRef.current?.focus();
    const onPointerDown = (e: MouseEvent): void => {
      if (!rootRef.current?.contains(e.target as Node)) onCloseRef.current();
    };
    const onWindowBlur = (e: FocusEvent): void => {
      if (e.target === window) onCloseRef.current();
    };
    document.addEventListener("mousedown", onPointerDown);
    window.addEventListener("blur", onWindowBlur);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("blur", onWindowBlur);
    };
  }, [open, inline]);

  const vw = typeof window !== "undefined" ? window.innerWidth || 1280 : 1280;
  const vh = typeof window !== "undefined" ? window.innerHeight || 800 : 800;
  const layout = useMemo(
    () =>
      computeFanLayout({
        anchorPoint,
        viewportWidth: vw,
        viewportHeight: vh,
        count: currentItems.length,
        spread,
        radiusPx,
      }),
    [anchorPoint, vw, vh, currentItems.length, spread, radiusPx],
  );

  if (!open) return null;

  const triggerItem = (item: FanMenuItem): void => {
    if (item.disabled) return;
    if (item.children?.length) {
      setStackIds((prev) => [...prev, item.id]);
      setActiveIdx(0);
      return;
    }
    item.onSelect?.();
    setStackIds([]);
    setActiveIdx(0);
    if (!inline) onClose();
  };

  const handleHubClick = (): void => {
    if (stackIds.length > 0) {
      setStackIds((prev) => prev.slice(0, -1));
      setActiveIdx(0);
    } else onClose();
  };

  const handleHoverIndex = (index: number): void => {
    if (!currentItems[index]?.disabled) setActiveIdx(index);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>): void => {
    if (e.key === "Backspace" && stackIds.length > 0) {
      e.preventDefault();
      handleHubClick();
      return;
    }
    const enabled = currentItems.flatMap((it, i) => (it.disabled ? [] : [i]));
    if (!enabled.length) return;
    const currentPos = enabled.indexOf(resolvedActiveIdx);
    const pos = currentPos >= 0 ? currentPos : 0;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIdx(enabled[(pos + 1) % enabled.length]!);
    } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIdx(enabled[(pos - 1 + enabled.length) % enabled.length]!);
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      triggerItem(currentItems[enabled[pos]!]!);
    }
  };

  const half = layout.diameterPx / 2;
  const content = (
    <div
      ref={rootRef}
      role="menu"
      tabIndex={-1}
      aria-label={
        currentFrame ? `${ariaLabel} · ${currentFrame.title}` : ariaLabel
      }
      data-inline={inline ? "true" : "false"}
      className="z-fan-menu"
      style={
        inline
          ? { width: layout.diameterPx, height: layout.diameterPx }
          : {
              width: layout.diameterPx,
              height: layout.diameterPx,
              transform: `translate3d(${layout.centerX - half}px, ${layout.centerY - half}px, 0)`,
            }
      }
      onKeyDown={handleKeyDown}
    >
      <FanMenuStage
        layout={layout}
        items={currentItems}
        activeIdx={resolvedActiveIdx}
        hasSubmenuStack={Boolean(currentFrame)}
        submenuTitle={currentFrame?.title}
        centerLabel={centerLabel}
        centerIcon={centerIcon}
        centerAvatar={centerAvatar}
        onHoverIndex={handleHoverIndex}
        onTriggerItem={triggerItem}
        onHubClick={handleHubClick}
      />
    </div>
  );

  if (inline) return content;
  return typeof document !== "undefined"
    ? createPortal(content, document.body)
    : null;
}
