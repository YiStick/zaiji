/** @file 原尺寸 PNG 视觉无损 WebP 转换及高 DPI 缩略图；校验全部可见像素（alpha>0）与 ICC 后才接受编码结果。 */
import sharp from 'sharp';
import { assetHash } from './asset-files.ts';
import type { EncodedImage, ImageBounds } from './image-types.ts';

/** 固定实际编码器版本与参数作为缓存身份，参数变化不会复用旧结果；视觉无损采用 q100/m5 兼顾体积与冷构建耗时。 */
export const IMAGE_CODEC_VERSION = `sharp-${sharp.versions.sharp}-webp-${sharp.versions.webp}-visual-lossless-q100-m5-v3`;
/** 限制每次本地编码占用线程，批量并发由发布流程控制。 */
sharp.concurrency(1);

/** 判断 PNG 是否带不适合静态转码的内容。@param bytes 完整 PNG。@returns 保留原格式的原因或空值。 */
function preservePngReason(bytes: Buffer): string | null {
  /** chunks 按原顺序扫描，避免把 APNG 误当成单帧图片；icc、srgb 标记颜色解释。 */
  const chunks = new Map<string, Buffer>();
  for (let offset = 8; offset + 12 <= bytes.length;) {
    /** length、end、type 为当前 PNG 块边界及类型。 */
    const length = bytes.readUInt32BE(offset);
    const end = offset + length + 12;
    const type = bytes.toString('ascii', offset + 4, offset + 8);
    if (end > bytes.length) throw new Error('PNG 块边界损坏');
    chunks.set(type, bytes.subarray(offset + 8, end - 4));
    offset = end;
    if (type === 'IEND') break;
  }
  if (chunks.has('acTL')) return 'animation-preserved';
  if (!chunks.has('iCCP') && !chunks.has('sRGB')) {
    /** gamma、chromaticity 非标准值无法直接等价为 WebP 默认颜色解释，因此保留原图。 */
    const gamma = chunks.get('gAMA');
    const chromaticity = chunks.get('cHRM');
    if (gamma && (gamma.length !== 4 || gamma.readUInt32BE(0) !== 45455))
      return 'custom-colour-preserved';
    if (
      chromaticity &&
      (chromaticity.length !== 32 ||
        [31270, 32900, 64000, 33000, 30000, 60000, 15000, 6000].some(
          (value, index) => chromaticity.readUInt32BE(index * 4) !== value,
        ))
    )
      return 'custom-colour-preserved';
  }
  return null;
}

/** 按浏览器常用 sRGB RGBA 解码，包含全部透明像素。@param bytes 图片内容。@returns 解码字节与尺寸。 */
export async function imagePixels(bytes: Buffer) {
  return sharp(bytes)
    .toColourspace('srgb')
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
}

/**
 * 将完全透明像素（alpha=0）的不可见 RGB 归零，保证所有可见与半透明像素（alpha>0）逐字节严格一致。
 * @param rgba 原始 sRGB RGBA 像素缓冲。
 * @returns 视觉等价 RGBA 缓冲，供无损编码与构建校验共用。
 */
export function normalizeVisibleRgba(rgba: Buffer): Buffer {
  const normalized = Buffer.from(rgba);
  for (let offset = 0; offset + 3 < normalized.length; offset += 4) {
    if (normalized[offset + 3] === 0) {
      normalized[offset] = 0;
      normalized[offset + 1] = 0;
      normalized[offset + 2] = 0;
    }
  }
  return normalized;
}

/**
 * 忽略内嵌 ICC 解码原始 sRGB RGBA 并归一化完全透明像素，防止宽色域裁切掩盖通道差异。
 * @param bytes 图片内容。
 * @returns 原始可见像素 RGBA 缓冲，供编码自检与构建后校验共用。
 */
export async function rawVisibleRgba(bytes: Buffer): Promise<Buffer> {
  const raw = await sharp(bytes, { ignoreIcc: true })
    .toColourspace('srgb')
    .ensureAlpha()
    .raw()
    .toBuffer();
  return normalizeVisibleRgba(raw);
}

/**
 * 按高 DPI 物理边界生成 8-bit sRGB 缩略图 PNG 参考（编码与构建后校验共用单一实现，防缩放口径漂移）。
 * @param source 已去 XMP 的原始 PNG 字节。
 * @param bounds 目标物理宽高上限。
 * @returns 缩放后的 8-bit sRGB PNG 字节。
 */
export async function resizeToThumbnailPng(source: Buffer, bounds: ImageBounds): Promise<Buffer> {
  return sharp(source)
    .keepIccProfile()
    .toColourspace('srgb')
    .resize({
      width: bounds.width,
      height: bounds.height,
      fit: 'inside',
      withoutEnlargement: true,
      kernel: 'lanczos3',
    })
    .png()
    .toBuffer();
}

/** 转换一张已去 XMP 的 PNG。@param source 源字节。@param bounds 可选物理缩略图边界。@returns 已核对的较小图片。 */
export async function encodePng(source: Buffer, bounds?: ImageBounds): Promise<EncodedImage> {
  /** metadata、formatPreserve 保存原图解释和强制保留原因；动画、非标准色彩与旋转原件绝不降级。 */
  const metadata = await sharp(source).metadata();
  if (!metadata.width || !metadata.height || metadata.format !== 'png')
    throw new Error('静态图片不是有效 PNG');
  const formatPreserve =
    preservePngReason(source) ??
    (metadata.orientation && metadata.orientation !== 1 ? 'orientation-preserved' : null);
  /** resized 表示显式配置了缩略图边界且原图实际超标；未缩放的 16 位原图继续保留原件不静默降精度。 */
  const resized =
    !formatPreserve &&
    !!bounds &&
    (metadata.width > bounds.width || metadata.height > bounds.height);
  const preserve =
    formatPreserve ?? (!resized && metadata.depth !== 'uchar' ? 'precision-preserved' : null);
  const base = resized ? await resizeToThumbnailPng(source, bounds!) : source;
  /** pixels、visiblePixels、result 保存可见像素参考与默认 PNG 结果；失败或变大时沿用它。 */
  const pixels = await imagePixels(base);
  const visiblePixels = normalizeVisibleRgba(pixels.data);
  const result: EncodedImage = {
    data: base,
    format: 'png',
    width: pixels.info.width,
    height: pixels.info.height,
    sourceWidth: metadata.width,
    sourceHeight: metadata.height,
    pixelHash: assetHash(visiblePixels),
    resized,
    reason: preserve ?? 'png-smaller',
  };
  if (preserve) return result;
  /** webp、decoded、encodedMetadata 分别核对体积、全部可见 RGBA（alpha>0）以及原来的 ICC 配置。 */
  const webp = await sharp(base)
    .keepIccProfile()
    .webp({ lossless: true, exact: false, quality: 100, effort: 5 })
    .toBuffer();
  if (webp.length >= base.length) return result;
  const decoded = await imagePixels(webp);
  const encodedMetadata = await sharp(webp).metadata();
  const iccMatched = (metadata.icc ?? Buffer.alloc(0)).equals(
    encodedMetadata.icc ?? Buffer.alloc(0),
  );
  const rawMatched =
    !metadata.icc || (await rawVisibleRgba(base)).equals(await rawVisibleRgba(webp));
  if (
    decoded.info.width !== result.width ||
    decoded.info.height !== result.height ||
    !visiblePixels.equals(normalizeVisibleRgba(decoded.data)) ||
    !iccMatched ||
    !rawMatched
  ) {
    return { ...result, reason: 'pixel-or-profile-mismatch-preserved' };
  }
  return { ...result, data: webp, format: 'webp', reason: 'webp-smaller' };
}
