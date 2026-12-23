/** @file 列出使用公共图片组件的静态资源家族，以及经过显示尺寸核对的缩略图边界。 */
import type { ImageBounds } from './image-types.ts';

/** 家族内全部类型均离线发布，不依据当前账号持有量删图片。 */
export const IMAGE_FAMILIES = new Set([
  'cosmetics',
  'badges',
  'badge-support',
  'skills',
  'shikigami',
  'resources',
  'duel-ranks',
  'souls',
  'roles',
  'realm-cards',
  'hunlings',
  'pets',
  'creators',
]);

/** 判断是否由公共图片组件解析。@param file public 内相对路径。@returns 是否为可转码静态 PNG。 */
export function isPublishedImage(file: string): boolean {
  /** parts 拆开家族和文件名；GLB 依赖的原生贴图由依赖扫描另行保留，不改加载语义。 */
  const parts = file.split('/');
  return (
    parts.length === 3 &&
    parts[0] === 'assets' &&
    IMAGE_FAMILIES.has(parts[1]) &&
    parts[2].endsWith('.png')
  );
}

/** 返回已核对卡片所需的三倍物理尺寸。@param file public 相对路径。@returns 缩略图边界或空值。 */
export function imageThumbnailBounds(file: string): ImageBounds | undefined {
  // 仅头像框仍使用 62×84 CSS 小图；庭院、战斗主题和皮肤都有大图，保留原始分辨率。
  return /^assets\/cosmetics\/frame-[^/]+\.png$/.test(file)
    ? { width: 186, height: 252 }
    : undefined;
}
