/** @file 23 页精修和风导航图标 GameNavIcon（支持彩色精修图层、经 GameAssetImg 原图直用与暗色护晕）。 */
import { createElement, useState } from "react";
import { UI_ICON_SIZE_PX, type UiIconSize } from "@zaiji/ui";
import { GameAssetImg } from "../components/GameAssetImageContext.tsx";
import type { GameNavIconName } from "./nav-icons-a.ts";
import { GAME_NAV_ICONS } from "./nav-icons-b.ts";

/** GameNavIcon 组件属性。 */
export interface GameNavIconProps {
  readonly name: GameNavIconName;
  readonly size?: UiIconSize | number;
  readonly label?: string;
  /** 当存在游戏原图（御行达摩/太鼓/勾玉）时优先使用原图，加载失败自动回退精修 SVG。 */
  readonly preferAsset?: boolean;
}

/**
 * 渲染 23 页专属和风导航图标（支持彩色精修多图层 SVG、经 GameAssetImg 原图直用与暗色护晕）。
 * @param props 导航图标名称、尺寸、无障碍标签与原图优先开关。
 * @returns 原图节点或精修 SVG 图标。
 */
export function GameNavIcon({
  name,
  size = "md",
  label,
  preferAsset = false,
}: GameNavIconProps) {
  /** 按失败的原图逻辑地址记录错误态，避免切换导航项后误伤其他图标。 */
  const [failedAssetPath, setFailedAssetPath] = useState<string | null>(null);
  const def = GAME_NAV_ICONS[name];
  const px = typeof size === "number" ? size : UI_ICON_SIZE_PX[size];
  const assetFailed =
    Boolean(def.assetPath) && failedAssetPath === def.assetPath;

  if (preferAsset && def.assetPath && !assetFailed) {
    const assetPath = def.assetPath;
    return (
      <GameAssetImg
        src={assetPath}
        alt={label ?? ""}
        aria-hidden={label ? undefined : true}
        width={px}
        height={px}
        loading="lazy"
        onError={() => setFailedAssetPath(assetPath)}
        className={def.vaultHalo ? "z-game-halo" : undefined}
        style={{
          width: px,
          height: px,
          objectFit: "contain",
          flexShrink: 0,
        }}
      />
    );
  }

  return (
    <svg
      width={px}
      height={px}
      viewBox="0 0 24 24"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={def.vaultHalo ? "z-game-halo" : undefined}
      style={{ flexShrink: 0, display: "block" }}
    >
      {def.layers.map((layer, idx) =>
        createElement(layer.tag, {
          key: idx,
          ...layer.attrs,
          transform: layer.transform,
        }),
      )}
    </svg>
  );
}
