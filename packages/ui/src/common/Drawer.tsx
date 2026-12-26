/** @file 右侧三档宽度滑出抽屉组件（Portal 全窗挂载、Esc 关闭与焦点归还）。 */
import { useEffect, useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { IconButton } from "../base/IconButton.tsx";
import { usePresence } from "./use-presence.ts";

/** 抽屉标准三档宽度预设（sm 380 / md 440 / lg 520px）。 */
export type DrawerSize = "sm" | "md" | "lg";

const DRAWER_WIDTH_PX: Readonly<Record<DrawerSize, number>> = {
  sm: 380,
  md: 440,
  lg: 520,
} as const;

/** Drawer 组件属性。 */
export interface DrawerProps {
  /** 是否打开抽屉。 */
  readonly open: boolean;
  /** 关闭回调。 */
  readonly onClose: () => void;
  /** 抽屉顶栏标题。 */
  readonly title: ReactNode;
  /** 标题下方元信息摘要。 */
  readonly subtitle?: ReactNode;
  /** 宽度档位，默认 'md' (440px)。 */
  readonly size?: DrawerSize;
  /** 吸底操作栏节点。 */
  readonly footer?: ReactNode;
  /** 抽屉主体可滚动内容。 */
  readonly children: ReactNode;
}

/**
 * 渲染覆盖全窗（含侧栏与顶栏）的实底右侧详情抽屉（--z-idx-drawer: 400）。
 * @param props 开关、标题、宽度与内容。
 * @returns Portal 抽屉或 null。
 */
export function Drawer({
  open,
  onClose,
  title,
  subtitle,
  size = "md",
  footer,
  children,
}: DrawerProps) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const { mounted, state } = usePresence(open, 160);

  useEffect(() => {
    if (!open || typeof document === "undefined") return undefined;
    triggerRef.current = document.activeElement as HTMLElement | null;
    panelRef.current?.focus();

    const handleKeyDown = (e: KeyboardEvent): void => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onCloseRef.current();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      triggerRef.current?.focus?.();
    };
  }, [open]);

  if (!mounted || typeof document === "undefined") return null;

  return createPortal(
    <div style={{ position: "fixed", inset: 0, zIndex: "var(--z-idx-drawer)" }}>
      <div
        className="z-backdrop"
        data-state={state}
        aria-hidden="true"
        onClick={onClose}
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="z-drawer-panel"
        data-state={state}
        style={{ width: DRAWER_WIDTH_PX[size], outline: "none" }}
      >
        <div
          className="z-drawer-header"
          style={{
            display: "flex",
            alignItems: "flex-start",
            justifyContent: "space-between",
            gap: 12,
            padding: "16px 20px",
            borderBottom: "1px solid var(--z-border-subtle)",
            flexShrink: 0,
          }}
        >
          <div style={{ minWidth: 0 }}>
            <div
              id={titleId}
              style={{ fontSize: "var(--z-type-section)", fontWeight: 600 }}
            >
              {title}
            </div>
            {subtitle && (
              <div
                style={{
                  fontSize: "var(--z-type-meta)",
                  color: "var(--z-text-3)",
                  marginTop: 2,
                }}
              >
                {subtitle}
              </div>
            )}
          </div>
          <IconButton
            label="关闭抽屉"
            icon="close"
            size="sm"
            onClick={onClose}
          />
        </div>

        <div
          className="z-drawer-body"
          style={{ flex: 1, overflowY: "auto", padding: "16px 20px" }}
        >
          {children}
        </div>

        {footer && (
          <div
            className="z-drawer-footer"
            style={{
              padding: "12px 20px",
              borderTop: "1px solid var(--z-border-subtle)",
              display: "flex",
              justifyContent: "flex-end",
              gap: 8,
              flexShrink: 0,
            }}
          >
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
