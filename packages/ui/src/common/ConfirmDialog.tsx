/** @file 异步二次确认模态弹框 ConfirmDialog（支持加载锁闭、失败内联提示与危险/主色变体）。 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "../base/Button.tsx";
import { Dialog } from "./Dialog.tsx";
import type { DialogOriginPoint } from "./dialog-origin.ts";
import { NoticeBanner } from "./Notices.tsx";

/** 确认弹框的语义色调。 */
export type ConfirmDialogTone = "danger" | "primary";

/** ConfirmDialog 组件属性。 */
export interface ConfirmDialogProps {
  /** 是否打开确认弹框。 */
  readonly open: boolean;
  /** 关闭或取消确认回调。 */
  readonly onClose: () => void;
  /** 确认执行回调；返回 false 或抛出异常时保留弹框并展示错误提示。 */
  readonly onConfirm: () => Promise<boolean | void> | boolean | void;
  /** 确认标题。 */
  readonly title: ReactNode;
  /** 影响范围与不可逆后果说明。 */
  readonly description?: ReactNode;
  /** 确认按钮色调，默认 'danger'。 */
  readonly tone?: ConfirmDialogTone;
  /** 确认按钮文案，默认「确认」。 */
  readonly confirmLabel?: string;
  /** 异步提交中按钮文案，默认「处理中…」。 */
  readonly pendingLabel?: string;
  /** 取消按钮文案，默认「取消」。 */
  readonly cancelLabel?: string;
  /** 返回 false 或抛错时的默认错误提示。 */
  readonly errorMessage?: string;
  /** 附加自定义内容。 */
  readonly children?: ReactNode;
  /** 附加弹窗面板类名。 */
  readonly className?: string;
  /** 可选显式触发源点（透传至底层 Dialog）。 */
  readonly originPoint?: DialogOriginPoint | null;
}

/**
 * 渲染支持异步防重提交与失败保留的确认弹框。
 * @param props 开关状态、确认回调、文案与色调配置。
 * @returns 模态确认对话框。
 */
export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  tone = "danger",
  confirmLabel = "确认",
  pendingLabel = "处理中…",
  cancelLabel = "取消",
  errorMessage = "操作失败，请重试。",
  children,
  className,
  originPoint,
}: ConfirmDialogProps) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const sessionRef = useRef(0);

  useEffect(() => {
    sessionRef.current += 1;
    if (!open) {
      setPending(false);
      setError("");
    }
    return () => {
      sessionRef.current += 1;
    };
  }, [open]);

  /** 提交确认动作，使用会话序号隔离关窗重开后的陈旧异步结果。 */
  const handleConfirm = async (): Promise<void> => {
    if (pending) return;
    const sid = sessionRef.current;
    setPending(true);
    setError("");
    try {
      const result = await onConfirm();
      if (sid !== sessionRef.current) return;
      if (result === false) {
        setError(errorMessage);
      } else {
        onClose();
      }
    } catch (reason: unknown) {
      if (sid !== sessionRef.current) return;
      const msg =
        reason instanceof Error && reason.message.trim()
          ? reason.message
          : errorMessage;
      setError(msg);
    } finally {
      if (sid === sessionRef.current) {
        setPending(false);
      }
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      description={description}
      size="sm"
      role="alertdialog"
      closable={!pending}
      className={className}
      originPoint={originPoint}
      footer={
        <>
          <Button
            size="sm"
            variant="secondary"
            disabled={pending}
            onClick={onClose}
          >
            {cancelLabel}
          </Button>
          <Button
            size="sm"
            variant={tone === "danger" ? "danger" : "primary"}
            disabled={pending}
            loading={pending}
            onClick={() => {
              void handleConfirm();
            }}
          >
            {pending ? pendingLabel : confirmLabel}
          </Button>
        </>
      }
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {children}
        {error && <NoticeBanner tone="danger">{error}</NoticeBanner>}
      </div>
    </Dialog>
  );
}
