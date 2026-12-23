/** @file 按钮触发式本地文件选择器 FileTrigger（封装隐藏原生 file input）。 */
import { useRef, type ReactNode } from "react";
import {
  Button,
  type ButtonSize,
  type ButtonVariant,
} from "../base/Button.tsx";

/** FileTrigger 组件属性。 */
export interface FileTriggerProps {
  /** 允许选择的扩展名或 MIME 类型（如 '.json'、'image/png,image/jpeg'）。 */
  readonly accept?: string;
  /** 是否允许多选，默认 false。 */
  readonly multiple?: boolean;
  /** 选择有效文件列表后的回调。 */
  readonly onFiles: (files: readonly File[]) => void;
  /** 触发按钮视觉变体，默认 'secondary'。 */
  readonly variant?: ButtonVariant;
  /** 触发按钮尺寸，默认 'sm'。 */
  readonly size?: ButtonSize;
  /** 是否禁用文件选择。 */
  readonly disabled?: boolean;
  /** 可选前置图标。 */
  readonly leadingIcon?: ReactNode;
  /** 附加按钮类名。 */
  readonly className?: string;
  /** 无障碍名称。 */
  readonly ariaLabel?: string;
  /** 按钮文案，默认「选择文件」。 */
  readonly children?: ReactNode;
}

/**
 * 渲染紧凑按钮式文件选择触发器，避免业务层直接书写原生 input[type="file"]。
 * @param props 文件过滤、回调与按钮外观配置。
 * @returns 包装隐藏文件输入与标准按钮的触发组件。
 */
export function FileTrigger({
  accept,
  multiple = false,
  onFiles,
  variant = "secondary",
  size = "sm",
  disabled = false,
  leadingIcon,
  className,
  ariaLabel,
  children = "选择文件",
}: FileTriggerProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <span style={{ display: "inline-flex", alignItems: "center" }}>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        multiple={multiple}
        disabled={disabled}
        aria-hidden="true"
        tabIndex={-1}
        style={{ display: "none" }}
        onChange={(event) => {
          const list = event.target.files;
          if (list && list.length > 0 && !disabled) {
            const arr = Array.from(list);
            onFiles(multiple ? arr : arr.slice(0, 1));
          }
          event.target.value = "";
        }}
      />
      <Button
        variant={variant}
        size={size}
        disabled={disabled}
        leadingIcon={leadingIcon}
        className={className}
        aria-label={ariaLabel}
        onClick={() => {
          if (!disabled) inputRef.current?.click();
        }}
      >
        {children}
      </Button>
    </span>
  );
}
