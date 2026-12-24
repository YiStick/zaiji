/** @file 游戏原版位图安全渲染容器 GameAssetIcon（经 GameAssetImg 接入宿主发布态图片解析，与导航图标解耦）。 */
import { useState, type CSSProperties } from "react";
import { UI_ICON_SIZE_PX, type UiIconSize } from "@zaiji/ui";
import { GameAssetImg } from "../components/GameAssetImageContext.tsx";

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

/**
 * 渲染游戏原版高清图标，经 GameAssetImg 接入宿主发布态解析；缺图或加载失败时诚实展示文字微标。
 * @param props 原图地址、尺寸、裁切方式与占位文字配置。
 * @returns 原版位图或双字占位微标。
 */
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
  /** 按失败的逻辑地址记录错误态，避免 src 切换为新地址后卡在旧占位分支。 */
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const px = typeof size === "number" ? size : UI_ICON_SIZE_PX[size];
  const failed = Boolean(src) && failedSrc === src;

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
    <GameAssetImg
      src={src}
      alt={alt}
      width={px}
      height={px}
      loading="lazy"
      onError={() => setFailedSrc(src)}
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
