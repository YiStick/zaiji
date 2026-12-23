/** @file 四变体三尺寸通用操作按钮原语（内置 loading 防抖锁宽）。 */
import type { ButtonHTMLAttributes, ReactNode, Ref } from "react";
import { Spinner } from "./Spinner.tsx";

/** 按钮视觉变体。 */
export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";

/** 按钮高度尺寸档位（xs 26px / sm 32px / md 36px / lg 40px / auto 自适应多行卡片）。 */
export type ButtonSize = "xs" | "sm" | "md" | "lg" | "auto";

/** 按钮几何轮廓形状。 */
export type ButtonShape = "default" | "pill" | "circle";

/** Button 组件属性。 */
export interface ButtonProps extends Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  "type"
> {
  /** React 19 原生按钮引用透传。 */
  readonly ref?: Ref<HTMLButtonElement>;
  /** 原生按钮类型，默认显式锁定为 'button' 防止表单误提交。 */
  readonly type?: "button" | "submit" | "reset";
  /** 视觉变体，默认 'secondary'。 */
  readonly variant?: ButtonVariant;
  /** 尺寸档位，默认 'md' (36px)；多行卡片/磁贴按钮请传 'auto'。 */
  readonly size?: ButtonSize;
  /** 轮廓形状，默认 'default'。 */
  readonly shape?: ButtonShape;
  /** 切换式按钮的激活态（同步透传 aria-pressed 与 data-active）。 */
  readonly active?: boolean;
  /** 是否处于异步处理中（自动屏蔽重复点击并显示旋转指示器）。 */
  readonly loading?: boolean;
  /** 前置图标槽位。 */
  readonly leadingIcon?: ReactNode;
  /** 后置图标槽位。 */
  readonly trailingIcon?: ReactNode;
}

/**
 * 渲染随三大设计风格自适应轮廓与按压触感的标准按钮。
 * @param props 按钮属性。
 * @returns 原生 button 元素。
 */
export function Button({
  ref,
  type = "button",
  variant = "secondary",
  size = "md",
  shape = "default",
  active,
  loading = false,
  disabled = false,
  leadingIcon,
  trailingIcon,
  className,
  children,
  ...rest
}: ButtonProps) {
  const classes = [
    "z-btn",
    `z-btn-${variant}`,
    size !== "md" ? `z-btn-${size}` : "",
    shape !== "default" ? `z-btn-${shape}` : "",
    className ?? "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <button
      ref={ref}
      // eslint-disable-next-line react/button-has-type -- Button 原语透传受类型约束的 button/submit/reset，默认 button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      aria-pressed={active !== undefined ? active : rest["aria-pressed"]}
      data-active={active ? "true" : undefined}
      className={classes}
      {...rest}
    >
      {loading ? <Spinner size="xs" decorative /> : leadingIcon}
      {children}
      {!loading && trailingIcon}
    </button>
  );
}
