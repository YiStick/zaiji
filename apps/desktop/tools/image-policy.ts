/** @file 列出使用公共图片组件的静态资源家族，以及经过显示尺寸核对的高 DPI 缩略图边界。 */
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

/**
 * 返回已核对组件显示尺寸的高 DPI 物理像素上限（不放大原图）；皮肤/庭院/战斗等大图保留原始分辨率。
 * @param file public 相对路径。
 * @returns 缩略图边界或空值。
 */
export function imageThumbnailBounds(file: string): ImageBounds | undefined {
  // 头像框卡片显示框为 62×84 CSS（3× = 186×252）。
  if (/^assets\/cosmetics\/frame-[^/]+\.png$/.test(file)) return { width: 186, height: 252 };
  // 成就徽章图标框为 64×80 CSS（3× = 192×240）。
  if (/^assets\/badges\/[^/]+\.png$/.test(file)) return { width: 192, height: 240 };
  // 契灵（最大 240px CSS、同位动图 384²）与阴阳师角色（最大 210px CSS）按 512×512（2×+ 高 DPI）约束。
  if (/^assets\/(?:hunlings|roles)\/[^/]+\.png$/.test(file)) return { width: 512, height: 512 };
  // 桌宠肖像在 3D 降级态最大约 383×323 CSS，按 768×768 覆盖 200% DPI 避免放大发糊。
  if (/^assets\/pets\/[^/]+\.png$/.test(file)) return { width: 768, height: 768 };
  return undefined;
}
