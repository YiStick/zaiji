/** @file 统一显示式神头像，并在图片缺失或加载失败时显示明确占位。 */
import { useState } from "react";
import { GameAssetImg } from "./GameAssetImageContext.tsx";

/** ShikigamiAvatar 组件属性。 */
export interface ShikigamiAvatarProps {
  /** 图片地址，空值显示占位。 */
  readonly src?: string | null;
  /** 式神名称，用于替代文本。 */
  readonly name: string;
  /** 控制头像大小的样式类名，默认 hero-avatar。 */
  readonly className?: string;
}

/**
 * 显示式神头像，并在素材缺失或加载失败时诚实回退占位，切换地址自动重试。
 * @param props 头像地址、式神名称及样式类名。
 * @returns 头像图片或占位元素。
 */
export function ShikigamiAvatar({
  src,
  name,
  className = "hero-avatar",
}: ShikigamiAvatarProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  if (!src || failedSrc === src) {
    return (
      <span
        className={`${className} avatar-placeholder`.trim()}
        aria-label={`${name}头像不可用`}
      >
        ?
      </span>
    );
  }
  return (
    <GameAssetImg
      className={className}
      src={src}
      alt={`${name}头像`}
      loading="lazy"
      onError={() => setFailedSrc(src)}
    />
  );
}
