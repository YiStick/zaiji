/** @file 支持保头保尾中间省略与一键复制状态反馈的文本复制原语。 */
import { useEffect, useRef, useState } from "react";
import { UiIcon } from "../icons/UiIcon.tsx";

/**
 * 对长路径或方案码执行保头保尾中间省略，避免丢失末尾文件名。
 * @param text 原始字符串。
 * @param maxChars 最大可见字符数，默认 36。
 * @returns 中间省略后的字符串。
 */
export function truncateMiddle(text: string, maxChars = 36): string {
  if (text.length <= maxChars || maxChars < 10) return text;
  const keepHead = Math.ceil((maxChars - 3) * 0.55);
  const keepTail = Math.floor((maxChars - 3) * 0.45);
  return `${text.slice(0, keepHead)}...${text.slice(text.length - keepTail)}`;
}

/** CopyText 组件属性。 */
export interface CopyTextProps {
  /** 待复制的完整原始文本。 */
  readonly value: string;
  /** 可选展示文本（省略则按 middleEllipsis 处理 value）。 */
  readonly displayText?: string;
  /** 是否启用保头保尾中间省略，默认 false。 */
  readonly middleEllipsis?: boolean;
  /** 中间省略最大字符阈值，默认 36。 */
  readonly maxChars?: number;
  /** 是否采用等宽代码字体展示，默认 true。 */
  readonly monospace?: boolean;
  /** 字段中文名称，用于按钮无障碍说明（如「角色编号」）。 */
  readonly label?: string;
  /** 附加外层类名。 */
  readonly className?: string;
  /** 复制成功外部回调。 */
  readonly onCopied?: (value: string) => void;
}

/**
 * 渲染带复制图标与「已复制」短暂勾选反馈的文本块。
 * @param props 待复制值、截断模式与回调。
 * @returns CopyText 控件。
 */
export function CopyText({
  value,
  displayText,
  middleEllipsis = false,
  maxChars = 36,
  monospace = true,
  label,
  className,
  onCopied,
}: CopyTextProps) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);
  const shown =
    displayText ?? (middleEllipsis ? truncateMiddle(value, maxChars) : value);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setCopied(false);
  }, [value]);

  const handleCopy = async (): Promise<void> => {
    if (!navigator.clipboard?.writeText) return;
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      return;
    }
    if (!mountedRef.current) return;
    if (timerRef.current !== null) clearTimeout(timerRef.current);
    setCopied(true);
    onCopied?.(value);
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      if (mountedRef.current) setCopied(false);
    }, 1600);
  };

  return (
    <span
      title={value}
      className={className}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        maxWidth: "100%",
        padding: "2px 8px",
        borderRadius: "var(--z-radius-ctrl)",
        background: "var(--z-bg-recessed)",
        border: "1px solid var(--z-border-subtle)",
        fontFamily: monospace ? "var(--z-font-mono)" : "var(--z-font-sans)",
        fontSize: "var(--z-type-meta)",
      }}
    >
      <span
        style={{
          overflow: "hidden",
          textOverflow: "ellipsis",
          whiteSpace: "nowrap",
        }}
      >
        {shown}
      </span>
      <button
        type="button"
        aria-label={copied ? "已复制" : label ? `复制${label}` : "复制内容"}
        onClick={() => {
          void handleCopy();
        }}
        className="z-focusable"
        style={{
          border: 0,
          padding: 2,
          background: "transparent",
          color: copied ? "var(--z-success-fg)" : "var(--z-text-2)",
          cursor: "pointer",
          display: "inline-flex",
        }}
      >
        <UiIcon name={copied ? "copied" : "copy"} size="xs" />
      </button>
    </span>
  );
}
