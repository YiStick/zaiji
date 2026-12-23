/** @file 多行文本输入原语：支持错误态、禁用态与高对比可复制只读态。 */
import type { Ref, TextareaHTMLAttributes } from "react";

/** Textarea 组件属性。 */
export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  /** React 19 原生文本域引用透传。 */
  readonly ref?: Ref<HTMLTextAreaElement>;
  /** 是否处于表单校验失败态。 */
  readonly invalid?: boolean;
}

/**
 * 渲染遵循统一边框对比度护栏的多行文本域。
 * @param props 文本域属性。
 * @returns textarea 元素。
 */
export function Textarea({
  ref,
  invalid = false,
  disabled = false,
  readOnly = false,
  rows = 3,
  className,
  style,
  ...rest
}: TextareaProps) {
  return (
    <textarea
      ref={ref}
      rows={rows}
      disabled={disabled}
      readOnly={readOnly}
      aria-invalid={invalid || undefined}
      className={
        className
          ? `z-textarea-el z-focusable ${className}`
          : "z-textarea-el z-focusable"
      }
      style={{
        ...(invalid ? { borderColor: "var(--z-danger-fg)" } : {}),
        ...(disabled ? { opacity: 0.48, cursor: "not-allowed" } : {}),
        ...(readOnly ? { backgroundColor: "var(--z-bg-recessed)" } : {}),
        ...style,
      }}
      {...rest}
    />
  );
}
