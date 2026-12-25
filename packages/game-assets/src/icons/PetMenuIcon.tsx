/** @file 桌崽扇形右键菜单专属和风矢量图标 PetMenuIcon 与式神小头像图标 PetCharacterAvatarIcon。 */
import { createElement, useState } from "react";
import { UI_ICON_SIZE_PX, type UiIconSize } from "@zaiji/ui";
import { GameAssetImg } from "../components/GameAssetImageContext.tsx";
import { PET_MENU_ICONS, type PetMenuIconName } from "./pet-menu-icons.ts";

/** PetMenuIcon 组件属性。 */
export interface PetMenuIconProps {
  /** 桌崽右键菜单专属和风图标名称。 */
  readonly name: PetMenuIconName;
  /** 尺寸档位或像素值；默认 20px 以匹配扇叶图标槽位并清晰呈现多图层和风细节。 */
  readonly size?: UiIconSize | number;
  /** 独立展示时的无障碍名称；缺省时视为随文字装饰图标。 */
  readonly label?: string;
}

/**
 * 渲染桌崽扇形右键菜单统一风格的精修彩色和风 SVG 图标（支持黑曜主题暗色护晕）。
 * @param props 图标标识、渲染尺寸与可选无障碍名称。
 * @returns 24×24 多图层和风矢量 SVG 节点。
 */
export function PetMenuIcon({ name, size = "md", label }: PetMenuIconProps) {
  const def = PET_MENU_ICONS[name];
  const px = typeof size === "number" ? size : UI_ICON_SIZE_PX[size];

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
      data-pet-icon={name}
      className={def.vaultHalo ? "z-game-halo" : undefined}
      style={{ flexShrink: 0, display: "block" }}
    >
      {def.layers.map((layer) =>
        createElement(layer.tag, {
          key: layer.id,
          ...layer.attrs,
          transform: layer.transform,
        }),
      )}
    </svg>
  );
}

/** PetCharacterAvatarIcon 组件属性。 */
export interface PetCharacterAvatarIconProps {
  /** 式神本地逻辑头像路径；为空或加载失败时自动回退瓷白狐面星芒图标。 */
  readonly avatarSrc?: string;
  /** 容器像素直径或尺寸档位，默认 22px 贴合扇叶头像槽位。 */
  readonly size?: UiIconSize | number;
  /** 无障碍替代文本；默认空串作为伴随文字的装饰头像。 */
  readonly alt?: string;
  /** 无有效头像或加载失败时的回退和风图标名，默认 `"switch"`。 */
  readonly fallbackIcon?: PetMenuIconName;
}

/**
 * 渲染桌崽「形象与模型」二级子扇面中的圆形式神小头像，经 GameAssetImg 接入宿主发布态解析并在缺失或破图时诚实回退和风图标。
 * @param props 头像路径、尺寸与回退图标配置。
 * @returns 圆形头像容器或回退和风 SVG 图标。
 */
export function PetCharacterAvatarIcon({
  avatarSrc,
  size = 22,
  alt = "",
  fallbackIcon = "switch",
}: PetCharacterAvatarIconProps) {
  /** 按失败的逻辑路径记录错误态，避免切换角色头像地址后误沿用旧失败状态。 */
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const trimmed = avatarSrc?.trim() ?? "";
  const px = typeof size === "number" ? size : UI_ICON_SIZE_PX[size];

  if (!trimmed || failedSrc === trimmed) {
    const fallbackSize = px <= 16 ? px : px - 2;
    return (
      <PetMenuIcon
        name={fallbackIcon}
        size={fallbackSize}
        label={alt || undefined}
      />
    );
  }

  return (
    <span
      className="z-fan-node-avatar"
      style={{ width: px, height: px }}
      data-pet-avatar="true"
    >
      <GameAssetImg
        src={trimmed}
        alt={alt}
        width={px}
        height={px}
        loading="lazy"
        onError={() => setFailedSrc(trimmed)}
      />
    </span>
  );
}
