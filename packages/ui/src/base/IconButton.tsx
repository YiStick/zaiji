/** @file 强制携带无障碍 aria-label 与悬停说明的纯图标按钮原语。 */
import type { ButtonHTMLAttributes, ReactNode, Ref } from "react";
import { UiIcon, type UiIconName } from "../icons/UiIcon.tsx";
import type { ButtonSize, ButtonVariant } from "./Button.tsx";
import { Spinner } from "./Spinner.tsx";

/** IconButton 组件属性（强制要求可读中文 label）。 */
export interface IconButtonProps extends Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  "type" | "children" | "aria-label"
> {
  /** React 19 原生按钮引用透传。 */
  readonly ref?: Ref<HTMLButtonElement>;
  /** 必填无障碍说明与默认悬停提示文案。 */
  readonly label: string;
  /** 内置 120 枚通用图标名（与 customIcon 二选一）。 */
  readonly icon?: UiIconName;
  /** 自定义图标节点。 */
  readonly customIcon?: ReactNode;
  /** 视觉变体，默认 'ghost'。 */
  readonly variant?: ButtonVariant;
  /** 尺寸档位，默认 'md'。 */
  readonly size?: ButtonSize;
  /** 形状：默认正圆 'circle' 或标准圆角 'default'。 */
  readonly shape?: "circle" | "default";
  /** 切换式图标按钮的激活态。 */
  readonly active?: boolean;
  /** 异步忙碌态。 */
  readonly loading?: boolean;
}

/**
 * 渲染符合无障碍规范的纯图标按钮（强制绑定 aria-label 与 title）。
 * @param props 图标按钮属性。
 * @returns button 元素。
 */
export function IconButton({
  ref,
  label,
  icon,
  customIcon,
  variant = "ghost",
  size = "md",
  shape = "circle",
  active,
  loading = false,
  disabled = false,
  title,
  className,
  ...rest
}: IconButtonProps) {
  const classes = [
    "z-btn",
    `z-btn-${variant}`,
    size !== "md" ? `z-btn-${size}` : "",
    shape === "circle" ? "z-btn-circle" : "",
    className ?? "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <button
      ref={ref}
      type="button"
      aria-label={label}
      title={title ?? label}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      aria-pressed={active !== undefined ? active : rest["aria-pressed"]}
      data-active={active ? "true" : undefined}
      className={classes}
      {...rest}
    >
      {loading ? (
        <Spinner size="xs" decorative />
      ) : customIcon ? (
        customIcon
      ) : icon ? (
        <UiIcon
          name={icon}
          size={size === "lg" ? "md" : size === "xs" ? "xs" : "sm"}
        />
      ) : null}
    </button>
  );
}
