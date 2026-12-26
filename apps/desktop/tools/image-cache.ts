/** @file 按源内容、编码器和尺寸策略缓存已验证图片，绑定源哈希与源尺寸防缓存失配或篡改。 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { assetHash, ensureAssetDirectory, writeAssetFile } from './asset-files.ts';
import { encodePng, IMAGE_CODEC_VERSION } from './image-codec.ts';
import type { EncodedImage, ImageBounds } from './image-types.ts';

/** 标准 PNG 8 字节文件头加 IHDR 块标签（共 16 字节前缀，紧跟宽高各 4 字节大端无符号整数）。 */
const PNG_IHDR_PREFIX_HEX = '89504e470d0a1a0a0000000d49484452';

/** 可序列化的编码缓存，强绑定源图片 SHA-256 与输出字节 SHA-256。 */
interface CachedImage extends Omit<EncodedImage, 'data'> {
  /** 源 PNG 原始字节 SHA-256，防止外部缓存条目与当前输入源脱钩。 */
  sourceSha256?: string;
  /** 发布字节校验值；内容相同的文件才能复用。 */
  sha256: string;
  /** 原样 PNG 不重复存字节，其余结果保存在本次 key 对应文件。 */
  stored: boolean;
}

/** 从源 PNG 头部直接解析真实物理宽高；非标准 PNG 时返回 null。 */
function readPngHeaderDimensions(source: Buffer): { width: number; height: number } | null {
  if (source.length < 24) return null;
  if (source.subarray(0, 16).toString('hex') !== PNG_IHDR_PREFIX_HEX) return null;
  const width = source.readUInt32BE(16);
  const height = source.readUInt32BE(20);
  return width > 0 && height > 0 ? { width, height } : null;
}

/** 校验缓存字段。@param value 未知 JSON。@returns 是否为完整的内部编码记录。 */
function validCache(value: unknown): value is CachedImage {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  /** entry 是待校验对象，各尺寸必须为正整数，避免损坏 JSON 被当作有效图片。 */
  const entry = value as Record<string, unknown>;
  const validOptSourceSha =
    entry.sourceSha256 === undefined ||
    (typeof entry.sourceSha256 === 'string' && /^[a-f0-9]{64}$/.test(entry.sourceSha256));
  return (
    validOptSourceSha &&
    (entry.format === 'png' || entry.format === 'webp') &&
    typeof entry.resized === 'boolean' &&
    typeof entry.reason === 'string' &&
    typeof entry.stored === 'boolean' &&
    (entry.stored || (entry.format === 'png' && !entry.resized)) &&
    ['width', 'height', 'sourceWidth', 'sourceHeight'].every(
      (key) => typeof entry[key] === 'number' && Number.isInteger(entry[key]) && entry[key] > 0,
    ) &&
    ['pixelHash', 'sha256'].every(
      (key) => typeof entry[key] === 'string' && /^[a-f0-9]{64}$/.test(entry[key]),
    )
  );
}

/** 获取或生成图片缓存。@param source 源 PNG。@param directory 专属缓存目录。@param bounds 可选尺寸。@returns 已核对结果。 */
export async function cachedPng(
  source: Buffer,
  directory: string,
  bounds?: ImageBounds,
): Promise<EncodedImage> {
  ensureAssetDirectory(directory);
  const sourceSha = assetHash(source);
  const sourceDims = readPngHeaderDimensions(source);
  /** key、recordFile 将当前内容、编码器和尺寸绑定；不依赖源文件名或修改时间。 */
  const key = assetHash(
    Buffer.concat([source, Buffer.from(JSON.stringify([IMAGE_CODEC_VERSION, bounds ?? null]))]),
  );
  const recordFile = join(directory, `${key}.json`);
  if (existsSync(recordFile)) {
    try {
      /** entry、data 只有源哈希、源尺寸、格式魔数与输出字节哈希全部吻合时才复用。 */
      const entry: unknown = JSON.parse(readFileSync(recordFile, 'utf8'));
      if (
        validCache(entry) &&
        entry.sourceSha256 === sourceSha &&
        (!sourceDims ||
          (entry.sourceWidth === sourceDims.width && entry.sourceHeight === sourceDims.height))
      ) {
        const data = entry.stored
          ? readFileSync(join(directory, `${key}.${entry.format}`))
          : source;
        /** signature 再核对格式，损坏记录不能把 PNG 字节误标为 WebP。 */
        const signature =
          entry.format === 'png'
            ? data.subarray(0, 8).toString('hex') === '89504e470d0a1a0a'
            : data.length >= 12 &&
              data.toString('ascii', 0, 4) === 'RIFF' &&
              data.toString('ascii', 8, 12) === 'WEBP';
        if (signature && assetHash(data) === entry.sha256) {
          return {
            data,
            format: entry.format,
            width: entry.width,
            height: entry.height,
            sourceWidth: entry.sourceWidth,
            sourceHeight: entry.sourceHeight,
            resized: entry.resized,
            pixelHash: entry.pixelHash,
            reason: entry.reason,
          };
        }
      }
    } catch {
      /* 缓存损坏或缺字节时重新生成，不修改原图。 */
    }
  }
  /** image、data、record 分别为编码结果、可序列化字段和最终校验记录。 */
  const image = await encodePng(source, bounds);
  const { data, ...fields } = image;
  const record: CachedImage = {
    ...fields,
    sourceSha256: sourceSha,
    sha256: assetHash(data),
    stored: !data.equals(source),
  };
  if (record.stored) writeAssetFile(join(directory, `${key}.${image.format}`), data);
  writeAssetFile(recordFile, JSON.stringify(record));
  return image;
}
