/** @file 2D 图集拆帧（Plist/Atlas 旋转还原）与 RGBA 像素哈希无损去重管线。 */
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

/** 计算图像解码后原始 RGBA 像素缓冲区的 SHA-256（不受 PNG 元数据干扰）。 */
export async function computeImagePixelSha256(
  imageBuffer: Buffer,
): Promise<string> {
  const { data } = await sharp(imageBuffer)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return createHash("sha256").update(data).digest("hex");
}

/**
 * 从整张大图集按坐标拆出透明 PNG 子图，自动还原 90 度旋转帧。
 * @param atlasPng 图集原始图像字节。
 * @param frames 子帧坐标清单。
 * @returns 拆解后的子图与像素哈希数组。
 */
export async function sliceAtlasFramesWithSharp(
  atlasPng: Buffer,
  frames: readonly AtlasFrameSpec[],
): Promise<SlicedSpriteResult[]> {
  const results: SlicedSpriteResult[] = [];

  for (const frame of frames) {
    const extractWidth = frame.rotated ? frame.height : frame.width;
    const extractHeight = frame.rotated ? frame.width : frame.height;
    let pipeline = sharp(atlasPng).extract({
      left: frame.x,
      top: frame.y,
      width: extractWidth,
      height: extractHeight,
    });
    if (frame.rotated) {
      pipeline = pipeline.rotate(-90);
    }
    const pngBuffer = await pipeline.png().toBuffer();
    const pixelSha256 = await computeImagePixelSha256(pngBuffer);
    results.push({
      name: frame.name,
      pngBuffer,
      width: frame.width,
      height: frame.height,
      pixelSha256,
    });
  }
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
