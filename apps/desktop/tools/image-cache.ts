/** @file 按源内容、编码器和尺寸策略缓存已验证图片，损坏的缓存重新编码。 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { assetHash, ensureAssetDirectory, writeAssetFile } from './asset-files.ts';
import { encodePng, IMAGE_CODEC_VERSION } from './image-codec.ts';
import type { EncodedImage, ImageBounds } from './image-types.ts';

/** 可序列化的编码缓存，不保存原始目录或账号信息。 */
interface CachedImage extends Omit<EncodedImage, 'data'> {
  /** 发布字节校验值；内容相同的文件才能复用。 */ sha256: string;
  /** 原样 PNG 不重复存字节，其余结果保存在本次 key 对应文件。 */ stored: boolean;
}

/** 校验缓存字段。@param value 未知 JSON。@returns 是否为完整的内部编码记录。 */
function validCache(value: unknown): value is CachedImage {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  /** entry 是待校验对象，各尺寸必须为正整数，避免损坏 JSON 被当作有效图片。 */
  const entry = value as Record<string, unknown>;
  return (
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
  /** key、recordFile 将当前内容、编码器和尺寸绑定；不依赖源文件名或修改时间。 */
  const key = assetHash(
    Buffer.concat([source, Buffer.from(JSON.stringify([IMAGE_CODEC_VERSION, bounds ?? null]))]),
  );
  const recordFile = join(directory, `${key}.json`);
  if (existsSync(recordFile)) {
    try {
      /** entry、data 只有字段和字节哈希均有效时才返回，不接受其他路径。 */
      const entry: unknown = JSON.parse(readFileSync(recordFile, 'utf8'));
      if (validCache(entry)) {
        const { sha256, stored, ...image } = entry;
        const data = stored ? readFileSync(join(directory, `${key}.${entry.format}`)) : source;
        /** signature 再核对格式，损坏记录不能把 PNG 字节误标为 WebP。 */
        const signature =
          image.format === 'png'
            ? data.subarray(0, 8).toString('hex') === '89504e470d0a1a0a'
            : data.toString('ascii', 0, 4) === 'RIFF' && data.toString('ascii', 8, 12) === 'WEBP';
        if (signature && assetHash(data) === sha256) return { ...image, data };
      }
    } catch {
      /* 缓存损坏或缺字节时重新生成，不修改原图。 */
    }
  }
  /** image、data、record 分别为编码结果、可序列化字段和最终校验记录。 */
  const image = await encodePng(source, bounds);
  const { data, ...fields } = image;
  const record: CachedImage = { ...fields, sha256: assetHash(data), stored: !data.equals(source) };
  if (record.stored) writeAssetFile(join(directory, `${key}.${image.format}`), data);
  writeAssetFile(recordFile, JSON.stringify(record));
  return image;
}
