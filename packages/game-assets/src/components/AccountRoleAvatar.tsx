/** @file 跨页面共用的游戏角色头像组件，支持安全地址校验、首字印章兜底与可选头像框叠层。 */
import { useState } from "react";
import { GameAssetImg } from "./GameAssetImageContext.tsx";
import {
  extractRoleInitial,
  resolveSafeRoleAvatarUrl,
  resolveSafeRoleFrameUrl,
} from "./role-avatar-helpers.ts";

/** 角色头像支持的三种标准尺寸档位。 */
export type AccountRoleAvatarSize = "sm" | "md" | "lg";

/** AccountRoleAvatar 组件属性。 */
export interface AccountRoleAvatarProps {
  /** 角色名称，用于旧快照或加载失败时的首字印章兜底。 */
  readonly name?: string | null;
  /** 角色头像地址（内部执行白名单校验，非法外链自动降级）。 */
  readonly avatarUrl?: string | null;
  /** 可选头像框本地静态路径（内部校验，加载失败静默隐藏）。 */
  readonly frameUrl?: string | null;
  /** 展示尺寸：sm（24px）、md（44px）、lg（58px）。 */
  readonly size?: AccountRoleAvatarSize;
  /** 是否渲染头像框叠层；默认 md/lg 开启、sm 关闭。 */
  readonly showFrame?: boolean;
  /** 调用方附加样式类名。 */
  readonly className?: string;
}

/** 单张图片的加载态绑定具体地址，地址变化时自动重置。 */
interface ImageLoadState {
  readonly src: string;
  readonly status: "loaded" | "failed";
}

/**
 * 渲染游戏角色头像：底层保留首字印章，头像加载完成后平滑显影，支持外层不裁切头像框叠层。
 * @param props 角色名、头像/头像框地址与展示尺寸。
 * @returns 带平滑降级与主题边框的角色头像节点。
 */
export function AccountRoleAvatar({
  name,
  avatarUrl,
  frameUrl,
  size = "md",
  showFrame,
  className,
}: AccountRoleAvatarProps) {
  const safeAvatarSrc = resolveSafeRoleAvatarUrl(avatarUrl);
  const frameEnabled = showFrame ?? size !== "sm";
  const safeFrameSrc = frameEnabled ? resolveSafeRoleFrameUrl(frameUrl) : null;

  const [imageState, setImageState] = useState<ImageLoadState | null>(null);
  const [frameState, setFrameState] = useState<ImageLoadState | null>(null);

  const imageLoaded = Boolean(
    safeAvatarSrc &&
    imageState?.src === safeAvatarSrc &&
    imageState.status === "loaded",
  );
  const imageFailed = Boolean(
    safeAvatarSrc &&
    imageState?.src === safeAvatarSrc &&
    imageState.status === "failed",
  );
  const frameLoaded = Boolean(
    safeFrameSrc &&
    frameState?.src === safeFrameSrc &&
    frameState.status === "loaded",
  );
  const frameFailed = Boolean(
    safeFrameSrc &&
    frameState?.src === safeFrameSrc &&
    frameState.status === "failed",
  );

  const renderAvatarImage = Boolean(safeAvatarSrc && !imageFailed);
  const renderFrameImage = Boolean(safeFrameSrc && !frameFailed);
  const initial = extractRoleInitial(name);
  const rootClassName = [
    "role-avatar",
    `role-avatar--${size}`,
    renderFrameImage ? "has-frame" : "",
    className ?? "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div
      className={rootClassName}
      data-size={size}
      data-has-image={imageLoaded ? "true" : undefined}
      data-has-frame={frameLoaded ? "true" : undefined}
      aria-hidden="true"
    >
      <div className="role-avatar-inner">
        <span className="role-avatar-initial">{initial}</span>
        {renderAvatarImage && safeAvatarSrc && (
          <GameAssetImg
            className="role-avatar-image"
            src={safeAvatarSrc}
            alt=""
            loading="lazy"
            decoding="async"
            data-loaded={imageLoaded ? "true" : undefined}
            onLoad={() =>
              setImageState({ src: safeAvatarSrc, status: "loaded" })
            }
            onError={() =>
              setImageState({ src: safeAvatarSrc, status: "failed" })
            }
          />
        )}
      </div>
      {renderFrameImage && safeFrameSrc && (
        <GameAssetImg
          className="role-avatar-frame"
          src={safeFrameSrc}
          alt=""
          loading="lazy"
          decoding="async"
          data-loaded={frameLoaded ? "true" : undefined}
          onLoad={() => setFrameState({ src: safeFrameSrc, status: "loaded" })}
          onError={() => setFrameState({ src: safeFrameSrc, status: "failed" })}
        />
      )}
    </div>
  );
}
