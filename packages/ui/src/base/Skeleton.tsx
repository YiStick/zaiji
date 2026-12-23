/** @file 原子几何骨架占位块原语（与 12 级字阶行高对齐，严守 CLS=0）。 */
import type { CSSProperties } from "react";
import {
  TYPOGRAPHY_SCALE,
  type TypographyRoleId,
} from "../tokens/typography-tokens.ts";

/** 原子骨架几何变体。 */
export type SkeletonVariant = "line" | "rect" | "circle" | "pill";

/** Skeleton 组件属性。 */
export interface SkeletonProps {
  /** 几何形状，默认 'line'。 */
  readonly variant?: SkeletonVariant;
  /** 绑定 12 级文字角色自动匹配像素高度（用于 line / pill）。 */
  readonly textRole?: TypographyRoleId;
  /** 显式宽度（数值默认 px 或百分比字符串）。 */
  readonly width?: number | string;
  /** 显式高度（数值默认 px 或字符串）。 */
  readonly height?: number | string;
  /** 重负载或省电模式下强制关闭扫光动画，仅展示柔和实色块。 */
  readonly staticMode?: boolean;
  /** 附加类名。 */
  readonly className?: string;
  /** 附加样式。 */
  readonly style?: CSSProperties;
}

/**
 * 渲染零业务耦合的原子几何骨架块（装饰子节点默认 aria-hidden="true"）。
 * @param props 形状、字阶与尺寸。
 * @returns 骨架占位块。
 */
export function Skeleton({
  variant = "line",
  textRole = "body",
  width,
  height,
  staticMode = false,
  className,
  style,
}: SkeletonProps) {
  const roleSpec = TYPOGRAPHY_SCALE[textRole];
  const defaultHeight =
    variant === "circle"
      ? typeof width === "number"
        ? width
        : 36
      : variant === "rect"
        ? 72
        : Math.round(roleSpec.sizePx * 1.15);
  const resolvedHeight = height ?? defaultHeight;
  const resolvedWidth =
    width ??
    (variant === "circle" ? resolvedHeight : variant === "pill" ? 76 : "100%");

  const borderRadius =
    variant === "circle" || variant === "pill"
      ? 9999
      : variant === "rect"
        ? "var(--z-radius-recessed)"
        : 6;

  return (
    <span
      aria-hidden="true"
      data-static={staticMode || undefined}
      className={className ? `z-skeleton ${className}` : "z-skeleton"}
      style={{
        display: "block",
        width: resolvedWidth,
        height: resolvedHeight,
        borderRadius,
        ...style,
      }}
    />
  );
}
