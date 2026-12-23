/** @file 博主头像组件，优先通过公共已发布图片解析渲染真实头像，缺失或加载失败时无痕降级为赛道首字徽章。 */
import { memo, useCallback, useState } from 'react';
import { AssetImage } from '../../../shared/components/AssetImage';
import { CREATOR_PLATFORM_META } from '../model/creator-catalog';
import type { CreatorProfile } from '../model/creator-types';

/** 头像固有渲染边长（像素），与样式 `.cr-avatar` 的 42px×42px 严格一致以消除加载期布局抖动。 */
const CREATOR_AVATAR_SIZE_PX = 42;

/** 博主头像组件的输入参数。 */
interface CreatorAvatarProps {
  /** 待展示头像的博主档案。 */
  readonly creator: CreatorProfile;
}

/**
 * 提取博主昵称的首个识别字符作为头像徽章文字。
 * @param name 博主主展示昵称。
 * @returns 去除常见 yys 前缀后的首个可见字符（英文自动大写）。
 */
export function getCreatorMonogram(name: string): string {
  /** stripped 去掉开头的 yys 前缀，避免多名博主徽章同为 Y。 */
  const stripped = name.replace(/^yys[\s·_-]*/i, '').trim();
  const source = stripped.length > 0 ? stripped : name.trim();
  return Array.from(source)[0]?.toLocaleUpperCase('zh-CN') ?? '博';
}

/**
 * 渲染博主头像：存在有效头像路径且未加载出错时显示真实图片，否则自动降级为赛道配色首字徽章。
 * @param props 包含博主档案的组件属性。
 * @returns 固定 `.cr-avatar` 尺寸与圆角的头像元素，名片卡与详情弹框通用。
 */
export const CreatorAvatar = memo(function CreatorAvatar({ creator }: CreatorAvatarProps) {
  /** failedSrc 记录触发 onError 的具体路径；切换博主或路径更新时自动重新尝试加载。 */
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  /** avatarPath 为有效非空头像逻辑路径；showImage 判断当前是否展示真实头像。 */
  const avatarPath = creator.avatar?.trim() ?? '';
  const showImage = avatarPath.length > 0 && failedSrc !== avatarPath;
  /** baseClass 保持与赛道配色一致的描边与背景语义。 */
  const baseClass = `cr-avatar cr-avatar--${creator.primaryCategory}`;

  /** 图片解码或读取失败时标记当前路径失败，触发降级为首字徽章。@returns 无返回值。 */
  const handleImageError = useCallback((): void => {
    setFailedSrc(avatarPath);
  }, [avatarPath]);

  if (!showImage) {
    /** monogram 在无头像或图片加载失败时作为兜底展示。 */
    const monogram = getCreatorMonogram(creator.name);
    return (
      <div className={baseClass} aria-hidden="true">
        {monogram}
      </div>
    );
  }

  /** sourceLabel 为头像来源平台中文名，用于悬停提示。 */
  const sourceLabel = creator.avatarSource
    ? CREATOR_PLATFORM_META[creator.avatarSource].label
    : undefined;
  const avatarTitle = sourceLabel ? `${creator.name}（头像来源：${sourceLabel}）` : undefined;

  return (
    <div className={`${baseClass} cr-avatar--image`} title={avatarTitle}>
      <AssetImage
        className="cr-avatar-img"
        src={avatarPath}
        alt={`${creator.name} 头像`}
        width={CREATOR_AVATAR_SIZE_PX}
        height={CREATOR_AVATAR_SIZE_PX}
        loading="lazy"
        decoding="async"
        draggable={false}
        onError={handleImageError}
      />
    </div>
  );
});
