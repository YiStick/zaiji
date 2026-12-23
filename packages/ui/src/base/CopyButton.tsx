/** @file 异步文本复制操作按钮 CopyButton（防并发重复提交与真实剪贴板状态回馈）。 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { UiIcon } from "../icons/UiIcon.tsx";
import { Button, type ButtonSize, type ButtonVariant } from "./Button.tsx";

/** CopyButton 组件属性。 */
export interface CopyButtonProps {
  /** 待写入剪贴板的原始文本，空值或空白时自动禁用。 */
  readonly value: string | null | undefined;
  /** 默认按钮文案，默认「复制」。 */
  readonly label?: ReactNode;
  /** 复制成功文案，默认「已复制」。 */
  readonly copiedLabel?: ReactNode;
  /** 复制失败文案，默认「复制失败，请手动复制」。 */
  readonly errorLabel?: ReactNode;
  /** 按钮视觉变体，默认 'secondary'。 */
  readonly variant?: ButtonVariant;
  /** 按钮尺寸档位，默认 'sm'。 */
  readonly size?: ButtonSize;
  /** 是否在按钮右侧展示可读状态文字，默认 true。 */
  readonly showFeedbackText?: boolean;
  /** 复制成功外部回调。 */
  readonly onCopied?: (value: string) => void;
  /** 外部强制禁用。 */
  readonly disabled?: boolean;
  /** 附加外层容器类名。 */
  readonly className?: string;
}

/**
 * 渲染仅在真实写入剪贴板成功后反馈「已复制」的复制按钮，切换文本时自动重置旧状态。
 * @param props 原文、文案、外观变体与回调。
 * @returns 带无障碍状态播报的复制控件。
 */
export function CopyButton({
  value,
  label = "复制",
  copiedLabel = "已复制",
  errorLabel = "复制失败，请手动复制",
  variant = "secondary",
  size = "sm",
  showFeedbackText = true,
  onCopied,
  disabled = false,
  className,
}: CopyButtonProps) {
  const [status, setStatus] = useState<
    "idle" | "pending" | "success" | "error"
  >("idle");
  const revisionRef = useRef(0);
  const pendingRef = useRef(false);

  useEffect(() => {
    revisionRef.current += 1;
    pendingRef.current = false;
    setStatus("idle");
    return () => {
      revisionRef.current += 1;
    };
  }, [value]);

  const canCopy =
    !disabled && typeof value === "string" && value.trim().length > 0;

  /** 异步写入剪贴板，使用版本号隔离过期结果。 */
  const handleCopy = async (): Promise<void> => {
    if (!canCopy || pendingRef.current || typeof value !== "string") return;
    pendingRef.current = true;
    setStatus("pending");
    const req = ++revisionRef.current;
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error("剪贴板不可用");
      }
      await navigator.clipboard.writeText(value);
      if (req === revisionRef.current) {
        setStatus("success");
        onCopied?.(value);
      }
    } catch {
      if (req === revisionRef.current) {
        setStatus("error");
      }
    } finally {
      if (req === revisionRef.current) {
        pendingRef.current = false;
      }
    }
  };

  return (
    <span
      data-state={status}
      className={className ? `z-copy-btn-wrap ${className}` : "z-copy-btn-wrap"}
    >
      <Button
        size={size}
        variant={variant}
        disabled={!canCopy || status === "pending"}
        loading={status === "pending"}
        leadingIcon={
          <UiIcon name={status === "success" ? "copied" : "copy"} size="xs" />
        }
        onClick={() => {
          void handleCopy();
        }}
      >
        {status === "pending" ? "正在复制…" : label}
      </Button>
      {showFeedbackText && (
        <span className="z-copy-btn-feedback" role="status" aria-live="polite">
          {status === "success" && copiedLabel}
          {status === "error" && errorLabel}
        </span>
      )}
    </span>
  );
}
