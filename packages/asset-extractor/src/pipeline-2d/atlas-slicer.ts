/** @file 2D 图集单次 RGBA 解码拆帧（Plist/Atlas 旋转还原）与像素哈希无损去重管线。 */
import { createHash } from "node:crypto";
import sharp from "sharp";

/** 单帧图集裁剪框描述。 */
export interface AtlasFrameSpec {
  readonly name: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** 图集打包时是否顺时针旋转了 90 度。 */
  readonly rotated?: boolean;
}

/** 拆帧产出的独立子图与像素级哈希。 */
export interface SlicedSpriteResult {
  readonly name: string;
  readonly pngBuffer: Buffer;
  readonly width: number;
  readonly height: number;
  readonly pixelSha256: string;
}

/** 子图 PNG 编码最大并发度，兼顾多核吞吐与内存峰值上界。 */
const PNG_ENCODE_CONCURRENCY = 4;
/** 单张输入图集允许解码的最大像素总数（8192 × 8192 = 67,108,864 像素）。 */
export const MAX_ATLAS_INPUT_PIXELS = 8192 * 8192;
/** 单批拆帧允许分配的最大累计子帧像素预算（134,217,728 像素）。 */
export const MAX_BATCH_SLICED_PIXELS = MAX_ATLAS_INPUT_PIXELS * 2;

/** 计算图像解码后原始 RGBA 像素缓冲区的 SHA-256（不受 PNG 元数据干扰，受像素上限保护防解压炸弹）。 */
export async function computeImagePixelSha256(
  imageBuffer: Buffer,
): Promise<string> {
  const { data } = await sharp(imageBuffer, {
    limitInputPixels: MAX_ATLAS_INPUT_PIXELS,
  })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return createHash("sha256").update(data).digest("hex");
}

/**
 * 从已解码的整图 RGBA 像素缓冲直接裁出指定子帧，并对 `rotated: true` 执行逆时针 90 度像素重排还原。
 * @param fullRgba 整张图集 4 通道 RGBA 缓冲区。
 * @param atlasWidth 图集像素总宽度。
 * @param atlasHeight 图集像素总高度。
 * @param frame 目标子帧坐标与旋转描述。
 * @returns 还原为正向 `frame.width × frame.height` 的独立 RGBA Buffer。
 */
export function extractAtlasFrameRgba(
  fullRgba: Buffer,
  atlasWidth: number,
  atlasHeight: number,
  frame: AtlasFrameSpec,
): Buffer {
  if (
    !Number.isInteger(atlasWidth) ||
    !Number.isInteger(atlasHeight) ||
    atlasWidth <= 0 ||
    atlasHeight <= 0 ||
    atlasWidth * atlasHeight > MAX_ATLAS_INPUT_PIXELS ||
    fullRgba.length < atlasWidth * atlasHeight * 4
  ) {
    throw new RangeError("图集 RGBA 像素缓冲区尺寸非法或字节长度不足 4 通道");
  }
  const { x, y, width, height, rotated = false } = frame;
  if (
    !Number.isInteger(x) ||
    !Number.isInteger(y) ||
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    x < 0 ||
    y < 0 ||
    width <= 0 ||
    height <= 0
  ) {
    throw new RangeError(`非法的子帧尺寸或坐标：${frame.name}`);
  }
  const packedW = rotated ? height : width;
  const packedH = rotated ? width : height;
  if (x + packedW > atlasWidth || y + packedH > atlasHeight) {
    throw new RangeError(`子帧裁剪区域超出图集边界：${frame.name}`);
  }

  const out = Buffer.alloc(width * height * 4);
  if (!rotated) {
    const rowBytes = width * 4;
    for (let dy = 0; dy < height; dy += 1) {
      const srcStart = ((y + dy) * atlasWidth + x) * 4;
      fullRgba.copy(out, dy * rowBytes, srcStart, srcStart + rowBytes);
    }
    return out;
  }

  // 图集打包为顺时针 90 度（packedW = height, packedH = width），逆时针旋转 90 度还原正向坐标。
  for (let dy = 0; dy < height; dy += 1) {
    const sx = x + (height - 1 - dy);
    for (let dx = 0; dx < width; dx += 1) {
      const sy = y + dx;
      const srcIdx = (sy * atlasWidth + sx) * 4;
      const dstIdx = (dy * width + dx) * 4;
      out[dstIdx] = fullRgba[srcIdx]!;
      out[dstIdx + 1] = fullRgba[srcIdx + 1]!;
      out[dstIdx + 2] = fullRgba[srcIdx + 2]!;
      out[dstIdx + 3] = fullRgba[srcIdx + 3]!;
    }
  }
  return out;
}

/**
 * 单次解码整张大图集 RGBA，内存中完成全部子帧切片、旋转还原与像素哈希，再按有界并发编码 PNG。
 * @param atlasPng 图集原始图像字节。
 * @param frames 子帧坐标清单。
 * @returns 拆解后的子图与像素哈希数组（保持输入顺序）。
 */
export async function sliceAtlasFramesWithSharp(
  atlasPng: Buffer,
  frames: readonly AtlasFrameSpec[],
): Promise<SlicedSpriteResult[]> {
  if (frames.length === 0) return [];
  let totalPixels = 0;
  for (const f of frames) {
    if (f.width > 0 && f.height > 0) {
      totalPixels += f.width * f.height;
      if (totalPixels > MAX_BATCH_SLICED_PIXELS) {
        throw new RangeError("单批图集拆帧累计像素超出安全内存预算");
      }
    }
  }
  const { data: fullRgba, info } = await sharp(atlasPng, {
    limitInputPixels: MAX_ATLAS_INPUT_PIXELS,
  })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const results = new Array<SlicedSpriteResult>(frames.length);
  let cursor = 0;
  const workerCount = Math.min(PNG_ENCODE_CONCURRENCY, frames.length);

  const runWorker = async (): Promise<void> => {
    while (cursor < frames.length) {
      const idx = cursor;
      cursor += 1;
      const frame = frames[idx]!;
      const frameRgba = extractAtlasFrameRgba(
        fullRgba,
        info.width,
        info.height,
        frame,
      );
      const pixelSha256 = createHash("sha256").update(frameRgba).digest("hex");
      const pngBuffer = await sharp(frameRgba, {
        raw: { width: frame.width, height: frame.height, channels: 4 },
      })
        .png()
        .toBuffer();
      results[idx] = {
        name: frame.name,
        pngBuffer,
        width: frame.width,
        height: frame.height,
        pixelSha256,
      };
    }
  };

  await Promise.all(Array.from({ length: workerCount }, () => runWorker()));
  return results;
}

/** 过滤掉与已入库 3,704+ 原图像素完全一致的重复切片，仅保留全新候选图。 */
export function deduplicateSpritesByPixelHash(
  sliced: readonly SlicedSpriteResult[],
  knownPixelHashes: ReadonlySet<string>,
): SlicedSpriteResult[] {
  const seenInBatch = new Set<string>();
  return sliced.filter((item) => {
    if (
      knownPixelHashes.has(item.pixelSha256) ||
      seenInBatch.has(item.pixelSha256)
    ) {
      return false;
    }
    seenInBatch.add(item.pixelSha256);
    return true;
  });
}
