/** @file 无障碍旋转加载指示器原语。 */

/** 加载指示器尺寸档位。 */
export type SpinnerSize = "xs" | "sm" | "md" | "lg";

const SPINNER_PX: Readonly<Record<SpinnerSize, number>> = {
  xs: 12,
  sm: 15,
  md: 20,
  lg: 28,
} as const;

/** Spinner 组件属性。 */
export interface SpinnerProps {
  /** 尺寸档位，默认 'sm' (15px)。 */
  readonly size?: SpinnerSize;
  /** 屏幕阅读器播报标签；内嵌在已有文案按钮中时可设为 decorative。 */
  readonly label?: string;
  /** 是否作为纯装饰子节点隐藏读屏，默认 false。 */
  readonly decorative?: boolean;
  /** 附加类名。 */
  readonly className?: string;
}

/**
 * 渲染轻量环形旋转加载态。
 * @param props 尺寸与无障碍参数。
 * @returns Spinner 节点。
 */
export function Spinner({
  size = "sm",
  label = "加载中",
  decorative = false,
  className,
}: SpinnerProps) {
  const px = SPINNER_PX[size];
  return (
    <span
      className={className ? `z-spinner ${className}` : "z-spinner"}
      style={{ width: px, height: px }}
      {...(decorative
        ? { "aria-hidden": true }
        : { role: "status", "aria-label": label })}
    />
  );
}
