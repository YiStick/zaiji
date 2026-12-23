/** @file 支持图片加载回退首字缩写的通用头像原语。 */
import { useState } from "react";

/** 头像尺寸档位。 */
export type AvatarSize = "xs" | "sm" | "md" | "lg" | "xl";

const AVATAR_PX: Readonly<Record<AvatarSize, number>> = {
  xs: 22,
  sm: 28,
  md: 36,
  lg: 44,
  xl: 56,
} as const;

/** Avatar 组件属性。 */
export interface AvatarProps {
  /** 图片地址（缺失或加载失败时自动回退至 fallbackText 或 name 首字）。 */
  readonly src?: string | null;
  /** 角色或对象名称。 */
  readonly name: string;
  /** 自定义首字缩写（默认取 name 首字符）。 */
  readonly fallbackText?: string;
  /** 尺寸档位，默认 'md' (36px)。 */
  readonly size?: AvatarSize;
  /** 轮廓形状：默认正圆 'circle' 或圆角方形 'rounded'。 */
  readonly shape?: "circle" | "rounded";
  /** 附加类名。 */
  readonly className?: string;
}

/**
 * 渲染零破图闪烁的通用头像原语。
 * @param props 图片、名称与尺寸。
 * @returns 头像容器。
 */
export function Avatar({
  src,
  name,
  fallbackText,
  size = "md",
  shape = "circle",
  className,
}: AvatarProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const px = AVATAR_PX[size];
  const showImage = Boolean(src) && src !== failedSrc;
  const initial = (fallbackText ?? name.trim().slice(0, 1)) || "?";

  return (
    <span
      title={name}
      className={className ? `z-avatar ${className}` : "z-avatar"}
      style={{
        display: "inline-grid",
        placeItems: "center",
        width: px,
        height: px,
        flexShrink: 0,
        overflow: "hidden",
        borderRadius: shape === "circle" ? 9999 : "var(--z-radius-ctrl)",
        background: "var(--z-brand-soft-bg)",
        color: "var(--z-brand-primary)",
        border: "1px solid var(--z-brand-soft-border)",
        fontWeight: 700,
        fontSize: Math.max(11, Math.round(px * 0.38)),
      }}
    >
      {showImage ? (
        <img
          src={src!}
          alt={name}
          loading="lazy"
          decoding="async"
          onError={() => setFailedSrc(src ?? null)}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            display: "block",
          }}
        />
      ) : (
        <span aria-hidden="true">{initial}</span>
      )}
    </span>
  );
}
