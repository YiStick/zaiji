/** @file 游戏原版位图安全渲染容器 GameAssetIcon（与 23 页和风导航图标解耦，便于按需摇树）。 */
import { useState, type CSSProperties } from "react";
import { UI_ICON_SIZE_PX, type UiIconSize } from "@zaiji/ui";

/** GameAssetIcon 原版游戏位图安全渲染属性。 */
export interface GameAssetIconProps {
  /** 已核实原图地址；为空或加载失败时诚实显示占位文字，不借用其他资产图。 */
  readonly src?: string | null;
  readonly alt: string;
  readonly size?: UiIconSize | number;
  readonly rounded?: boolean;
  readonly vaultHalo?: boolean;
  readonly fit?: "cover" | "contain";
  readonly fallbackText?: string;
  readonly style?: CSSProperties;
}

/** 渲染游戏原版高清图标，缺图或未收录时诚实展示文字微标。 */
export function GameAssetIcon({
  src,
  alt,
  size = "lg",
  rounded = false,
  vaultHalo = false,
  fit = "contain",
  fallbackText,
  style,
}: GameAssetIconProps) {
  const [failed, setFailed] = useState(false);
  const px = typeof size === "number" ? size : UI_ICON_SIZE_PX[size];

  if (!src || failed) {
    return (
      <span
        role="img"
        aria-label={alt}
        className="z-asset-fallback"
        style={{
          width: px,
          height: px,
          borderRadius: rounded ? "9999px" : "var(--z-radius-ctrl)",
          ...style,
        }}
      >
        {(fallbackText ?? alt).slice(0, 2)}
      </span>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      width={px}
      height={px}
      loading="lazy"
      onError={() => setFailed(true)}
      className={vaultHalo ? "z-game-halo" : undefined}
      style={{
        width: px,
        height: px,
        objectFit: fit,
        borderRadius: rounded ? "9999px" : "var(--z-radius-ctrl)",
        flexShrink: 0,
        ...style,
      }}
    />
  );
}
