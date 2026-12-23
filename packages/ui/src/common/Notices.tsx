/** @file 页内状态横幅 NoticeBanner 与右上角全局非阻塞通知 OperationNotice（--z-idx-toast: 800）。 */
import { type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { IconButton } from "../base/IconButton.tsx";
import { UiIcon, type UiIconName } from "../icons/UiIcon.tsx";
import { useOperationNoticeTimers } from "./use-notice-timers.ts";

/** 四种通知语义状态。 */
export type NoticeTone = "info" | "success" | "warning" | "danger";

const TONE_BANNER_STYLES: Readonly<Record<NoticeTone, CSSProperties>> = {
  info: {
    background: "var(--z-info-bg)",
    borderColor: "var(--z-info-bd)",
    color: "var(--z-info-fg)",
  },
  success: {
    background: "var(--z-success-bg)",
    borderColor: "var(--z-success-bd)",
    color: "var(--z-success-fg)",
  },
  warning: {
    background: "var(--z-warning-bg)",
    borderColor: "var(--z-warning-bd)",
    color: "var(--z-warning-fg)",
  },
  danger: {
    background: "var(--z-danger-bg)",
    borderColor: "var(--z-danger-bd)",
    color: "var(--z-danger-fg)",
  },
};

const TONE_ICONS: Readonly<Record<NoticeTone, UiIconName>> = {
  info: "info",
  success: "check-circle",
  warning: "warning",
  danger: "x-circle",
};

/** NoticeBanner 页内提示横幅属性。 */
export interface NoticeBannerProps {
  readonly tone?: NoticeTone;
  readonly title?: ReactNode;
  readonly children: ReactNode;
  readonly action?: ReactNode;
  readonly onClose?: () => void;
}

/** 渲染嵌入区块顶部的语义提示条。 */
export function NoticeBanner({
  tone = "info",
  title,
  children,
  action,
  onClose,
}: NoticeBannerProps) {
  return (
    <div
      role={tone === "danger" ? "alert" : "status"}
      style={{
        display: "flex",
        alignItems: "flex-start",
        justifyContent: "space-between",
        gap: 12,
        padding: "10px 14px",
        borderRadius: "var(--z-radius-recessed)",
        border: "1px solid",
        ...TONE_BANNER_STYLES[tone],
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "flex-start",
          gap: 10,
          minWidth: 0,
        }}
      >
        <UiIcon name={TONE_ICONS[tone]} size="sm" style={{ marginTop: 2 }} />
        <div
          style={{
            fontSize: "var(--z-type-control)",
            color: "var(--z-text-1)",
          }}
        >
          {title && (
            <div style={{ fontWeight: 600, marginBottom: 2 }}>{title}</div>
          )}
          <div style={{ color: "var(--z-text-2)" }}>{children}</div>
        </div>
      </div>
      <div
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 6,
          flexShrink: 0,
        }}
      >
        {action}
        {onClose && (
          <IconButton
            label="关闭横幅"
            icon="close"
            size="sm"
            onClick={onClose}
          />
        )}
      </div>
    </div>
  );
}

/** 单条右上角通知数据项。 */
export interface OperationNoticeItem {
  readonly id: string;
  readonly tone?: NoticeTone;
  readonly message: ReactNode;
  /** 为 true 时常驻不自动消失，等待用户手动点 ✕ 关闭。 */
  readonly persistent?: boolean;
  /** 自动关闭毫秒数，默认 3600ms。 */
  readonly durationMs?: number;
}

/** OperationNotice 全局通知栈属性。 */
export interface OperationNoticeProps {
  readonly items: readonly OperationNoticeItem[];
  readonly onDismiss: (id: string) => void;
}

/** 渲染最高层级（800）的右上角非阻塞通知栈（每条强制提供 ✕ 关闭按钮）。 */
export function OperationNotice({ items, onDismiss }: OperationNoticeProps) {
  useOperationNoticeTimers(items, onDismiss);

  if (items.length === 0 || typeof document === "undefined") return null;

  return createPortal(
    <div className="z-toast-stack" aria-live="polite">
      {items.map((item) => {
        const tone = item.tone ?? "info";
        return (
          <div
            key={item.id}
            role={tone === "danger" ? "alert" : "status"}
            className="z-toast-item"
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                minWidth: 0,
              }}
            >
              <span
                style={{
                  color: TONE_BANNER_STYLES[tone].color,
                  display: "inline-flex",
                }}
              >
                <UiIcon name={TONE_ICONS[tone]} size="sm" />
              </span>
              <span style={{ fontSize: "var(--z-type-control)" }}>
                {item.message}
              </span>
            </div>
            <IconButton
              label="关闭通知"
              icon="close"
              size="sm"
              onClick={() => onDismiss(item.id)}
            />
          </div>
        );
      })}
    </div>,
    document.body,
  );
}
