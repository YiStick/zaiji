/** @file 单行文本输入原语：区分禁用态与高对比可拖选只读态。 */
import type { InputHTMLAttributes, ReactNode, Ref } from "react";

/** Input 视觉变体：'default' 标准带框壳层，'bare' 零边框透明内嵌变体。 */
export type InputVariant = "default" | "bare";

/** Input 组件属性。 */
export interface InputProps extends Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "size" | "prefix"
> {
  /** React 19 原生输入框引用透传。 */
  readonly ref?: Ref<HTMLInputElement>;
  /** 前置图标或前缀文案。 */
  readonly leading?: ReactNode;
  /** 后置操作按钮或单位后缀。 */
  readonly trailing?: ReactNode;
  /** 是否处于表单校验错误态。 */
  readonly invalid?: boolean;
  /** 控件高度尺寸：'sm' (32px)、默认 'md' (36px) 或 'lg' (40px)。 */
  readonly controlSize?: "sm" | "md" | "lg";
  /** 视觉变体：默认 'default'，内嵌搜索栏可传 'bare' 移除壳层边框与阴影。 */
  readonly variant?: InputVariant;
}

/**
 * 渲染带前后插槽与 8 态视觉契约的单行输入框。
 * @param props 输入框属性。
 * @returns 包装后的输入壳层。
 */
export function Input({
  ref,
  leading,
  trailing,
  invalid = false,
  disabled = false,
  readOnly = false,
  controlSize = "md",
  variant = "default",
  className,
  style,
  ...rest
}: InputProps) {
  const isBare = variant === "bare";
  const minHeight = controlSize === "lg" ? 40 : controlSize === "sm" ? 32 : 36;
  return (
    <div
      data-size={controlSize}
      data-variant={isBare ? "bare" : undefined}
      data-invalid={invalid || undefined}
      data-disabled={disabled || undefined}
      data-readonly={readOnly || undefined}
      className={className ? `z-input-shell ${className}` : "z-input-shell"}
      style={{
        ...(isBare ? {} : { minHeight }),
        ...(readOnly && !isBare
          ? { backgroundColor: "var(--z-bg-recessed)" }
          : {}),
        ...style,
      }}
    >
      {leading && (
        <span
          style={{
            display: "inline-flex",
            color: "var(--z-text-3)",
            flexShrink: 0,
          }}
        >
          {leading}
        </span>
      )}
      <input
        ref={ref}
        disabled={disabled}
        readOnly={readOnly}
        aria-invalid={invalid || undefined}
        className="z-input-el"
        {...rest}
      />
      {trailing && (
        <span
          style={{
            display: "inline-flex",
            color: "var(--z-text-2)",
            flexShrink: 0,
          }}
        >
          {trailing}
        </span>
      )}
    </div>
  );
}
