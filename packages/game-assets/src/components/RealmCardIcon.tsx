/** @file 结界卡原版图标 RealmCardIcon 与图文标识 RealmCardIdentity 组件。 */
import { useState } from "react";
import { GameAssetImg } from "./GameAssetImageContext.tsx";
import { resolveRealmCardIcon } from "./realm-card-slot-helpers.ts";

/** 图标预设尺寸：行内徽章(sm)、紧凑槽位(md)或资产大图标(lg)。 */
export type RealmCardIconSize = "sm" | "md" | "lg";

/** RealmCardIcon 组件属性。 */
export interface RealmCardIconProps {
  /** 结界卡名称；未知类型或缺图时不借用其他卡片图片。 */
  readonly name: string;
  /** 可选结界卡星级（1–6）；提供时按游戏原版分档展示 1–3★ / 4–5★ / 6★ 图标。 */
  readonly star?: number | null;
  /** 可选显式图标地址覆盖；未传时按已核实原图清单解析。 */
  readonly iconSrc?: string | null;
  /** 图标尺寸档位，默认中等 md (28px)。 */
  readonly size?: RealmCardIconSize;
  /** 缺图或失败时的兜底策略：静默省略或显示菱形占位。 */
  readonly fallback?: "none" | "placeholder";
  /** 是否纯装饰（已有相邻文字说明时默认装饰隐藏）。 */
  readonly decorative?: boolean;
  /** 可选悬停卡种提示。 */
  readonly title?: string;
  /** 浏览器图片加载时机。 */
  readonly loading?: "eager" | "lazy";
  /** 附加样式类。 */
  readonly className?: string;
}

/**
 * 渲染已核实的结界卡本地原版图标，隔离单张加载失败并支持三档尺寸。
 * @param props 卡名、尺寸与缺图回退配置。
 * @returns 图标图片、菱形占位符或 null。
 */
export function RealmCardIcon({
  name,
  star,
  iconSrc,
  size = "md",
  fallback = "none",
  decorative = true,
  title,
  loading,
  className = "",
}: RealmCardIconProps) {
  const src = resolveRealmCardIcon(name, iconSrc, star);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const usable = Boolean(src && src !== failedSrc);

  if (!usable || !src) {
    if (fallback === "none") return null;
    return (
      <span
        className={`realm-card-icon-missing ${className}`.trim()}
        data-size={size}
        role="img"
        aria-label={`${name}图标暂缺`}
        title={title ?? "图标暂缺"}
      >
        ◇
      </span>
    );
  }

  return (
    <GameAssetImg
      className={`realm-card-icon-img ${className}`.trim()}
      data-size={size}
      src={src}
      alt={decorative ? "" : name}
      title={title}
      loading={loading}
      onError={() => setFailedSrc(src)}
    />
  );
}

/** RealmCardIdentity 组件属性。 */
export interface RealmCardIdentityProps {
  /** 卡片名称；未知类型保留其文字。 */
  readonly name: string;
  /** 可选结界卡星级（1–6），用于按原版分档选择高星图标。 */
  readonly star?: number | null;
  /** 可选显式图标地址覆盖。 */
  readonly iconSrc?: string | null;
  /** 图标与间距尺寸，默认大号 lg (42px)。 */
  readonly size?: RealmCardIconSize;
  /** 附加样式类。 */
  readonly className?: string;
}

/**
 * 统一展示结界卡的原版图标与文字名称，缺图或失败时保留明确菱形占位。
 * @param props 卡片名称与尺寸。
 * @returns 图标与名称组合节点。
 */
export function RealmCardIdentity({
  name,
  star,
  iconSrc,
  size = "lg",
  className,
}: RealmCardIdentityProps) {
  return (
    <span
      className={
        className ? `realm-card-identity ${className}` : "realm-card-identity"
      }
      data-size={size}
    >
      <RealmCardIcon
        name={name}
        star={star}
        iconSrc={iconSrc}
        size={size}
        fallback="placeholder"
        loading="lazy"
        className="realm-card-icon"
      />
      <span>{name}</span>
    </span>
  );
}
