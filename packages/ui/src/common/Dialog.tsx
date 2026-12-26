/** @file 全窗居中实底模态弹框 Dialog（--z-idx-dialog: 500）。 */
import {
  useEffect,
  useId,
  useRef,
  type CSSProperties,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { IconButton } from "../base/IconButton.tsx";
import { useDialogExitGhost } from "./dialog-exit-ghost.ts";
import { useDialogOrigin, type DialogOriginPoint } from "./dialog-origin.ts";
import { usePresence } from "./use-presence.ts";

/** 对话框宽度档位。 */
export type DialogSize = "sm" | "md" | "lg" | "xl" | "2xl";

const DIALOG_WIDTH_PX: Readonly<Record<DialogSize, number>> = {
  sm: 420,
  md: 540,
  lg: 680,
  xl: 860,
  "2xl": 1320,
} as const;

/** Dialog 组件属性。 */
export interface DialogProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly title: ReactNode;
  readonly description?: ReactNode;
  /** 标题上方可选眉标。 */
  readonly headerEyebrow?: ReactNode;
  readonly size?: DialogSize;
  /** 无障碍语义角色，默认 'dialog'，危险确认可使用 'alertdialog'。 */
  readonly role?: "dialog" | "alertdialog";
  /** 是否允许点击遮罩与右上角关闭，默认 true（不可中断关键写入时可关）。 */
  readonly closable?: boolean;
  /** 右上角关闭按钮无障碍文案，默认「关闭弹窗」。 */
  readonly closeLabel?: string;
  /** 附加对话框面板类名。 */
  readonly className?: string;
  /** 附加正文滚动区类名。 */
  readonly bodyClassName?: string;
  /** 可选显式触发源点（视口坐标 px）；传 null 强制居中，缺省自动追踪最近点击控件。 */
  readonly originPoint?: DialogOriginPoint | null;
  readonly footer?: ReactNode;
  readonly children?: ReactNode;
}

/** 渲染全窗居中实底模态弹框。 */
export function Dialog({
  open,
  onClose,
  title,
  description,
  headerEyebrow,
  size = "md",
  role = "dialog",
  closable = true,
  closeLabel = "关闭弹窗",
  className,
  bodyClassName,
  originPoint,
  footer,
  children,
}: DialogProps) {
  const titleId = useId();
  const wrapperRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const closableRef = useRef(closable);
  closableRef.current = closable;
  const { mounted, state } = usePresence(open, 240);
  useDialogOrigin(panelRef, open, originPoint);
  useDialogExitGhost(wrapperRef, open, 200);

  useEffect(() => {
    if (!open || typeof document === "undefined") return undefined;
    triggerRef.current = document.activeElement as HTMLElement | null;
    panelRef.current?.focus();

    const handleKeyDown = (e: KeyboardEvent): void => {
      if (e.key === "Escape" && closableRef.current) {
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
    <div
      ref={wrapperRef}
      style={
        {
          position: "fixed",
          inset: 0,
          zIndex: "var(--z-idx-dialog)",
          display: "grid",
          placeItems: "center",
          padding: 16,
          "--z-dialog-width": `${DIALOG_WIDTH_PX[size]}px`,
        } as CSSProperties
      }
    >
      <div
        className="z-backdrop"
        data-state={state}
        aria-hidden="true"
        onClick={() => {
          if (closable) onClose();
        }}
      />
      <div
        ref={panelRef}
        role={role}
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={className ? `z-dialog-panel ${className}` : "z-dialog-panel"}
        data-size={size}
        data-state={state}
        style={{ outline: "none" }}
      >
        <div className="z-dialog-header">
          <div>
            {headerEyebrow && (
              <div className="z-section-eyebrow" style={{ marginBottom: 4 }}>
                {headerEyebrow}
              </div>
            )}
            <div
              id={titleId}
              style={{ fontSize: "var(--z-type-section)", fontWeight: 600 }}
            >
              {title}
            </div>
            {description && (
              <div
                style={{
                  fontSize: "var(--z-type-meta)",
                  color: "var(--z-text-2)",
                  marginTop: 4,
                }}
              >
                {description}
              </div>
            )}
          </div>
          {closable && (
            <IconButton
              label={closeLabel}
              icon="close"
              size="sm"
              onClick={onClose}
            />
          )}
        </div>

        {children && (
          <div
            className={
              bodyClassName ? `z-dialog-body ${bodyClassName}` : "z-dialog-body"
            }
          >
            {children}
          </div>
        )}

        {footer && <div className="z-dialog-footer">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}
