/** @file 解析游戏 `ES'` 御魂方案载荷，并对图片执行多区域裁切与 jsQR/ZXing 双解码。 */
import { createHash } from 'node:crypto';
import { inflateSync } from 'node:zlib';
import jsQR from 'jsqr';
import sharp from 'sharp';
import { decodeQrWithZxing } from './soul-schemes/zxing-qr.ts';

/** 方案载荷用途：弃置方案或强化方案。 */
export type SchemePayloadKind = 'discard' | 'enhance';

/** 通过 `ES'` 头部与记录结构校验后的方案载荷摘要。 */
export interface ParsedSchemePayload {
  readonly payload: string;
  readonly kind: SchemePayloadKind;
  readonly ruleCount: number;
  readonly ruleNames: readonly string[];
}

/** 图片多尺度扫描用的整数裁切区域。 */
export interface CropRegion {
  readonly label: string;
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/** 从单张图片或视频帧中提取并验真的单条方案结果。 */
export interface ScannedSchemeMatch extends ParsedSchemePayload {
  readonly regionLabel: string;
  readonly sourceImageSha256: string;
}

/** 允许的最大单个载荷长度，防止异常大字符串消耗解压内存。 */
const MAX_PAYLOAD_LENGTH = 32_768;

/**
 * 校验并解析游戏内御魂方案二维码的 `eN...` 载荷。
 * @param raw 二维码原始解码字符串。
 * @returns 通过 `ES'` 魔数与类型位验证的摘要，非游戏方案码返回 null。
 */
export function parseSchemePayload(raw: string): ParsedSchemePayload | null {
  const payload = raw.trim();
  if (
    payload.length < 24 ||
    payload.length > MAX_PAYLOAD_LENGTH ||
    !/^eN[A-Za-z0-9+/=]+$/.test(payload)
  ) {
    return null;
  }
  let inflated: Buffer;
  try {
    inflated = inflateSync(Buffer.from(payload, 'base64'));
  } catch {
    return null;
  }
  // 头部固定 17 字节：0..2 为 `ES` (45 53)，2 为版本字节，3..16 为方案标识，16 为用途字节。
  if (inflated.length < 18 || inflated[0] !== 0x45 || inflated[1] !== 0x53) {
    return null;
  }
  const kindByte = inflated[16];
  if (kindByte !== 0x00 && kindByte !== 0x01) {
    return null;
  }
  const kind: SchemePayloadKind = kindByte === 0x00 ? 'discard' : 'enhance';
  const ruleNames = extractRuleNames(inflated);
  return { payload, kind, ruleCount: ruleNames.length, ruleNames };
}

/** 按长度前缀记录结构提取全部规则名，结构不匹配时回退提取可见中文名称。 */
function extractRuleNames(inflated: Buffer): string[] {
  const names: string[] = [];
  let offset = 17;
  let framed = true;
  while (offset < inflated.length) {
    const nameLen = inflated[offset++];
    if (!nameLen || offset + nameLen >= inflated.length) {
      framed = false;
      break;
    }
    const name = inflated
      .subarray(offset, offset + nameLen)
      .toString('utf8')
      .trim();
    offset += nameLen;
    offset += 1 + inflated[offset];
    if (offset >= inflated.length) {
      framed = false;
      break;
    }
    offset += 1 + inflated[offset];
    if (offset > inflated.length) {
      framed = false;
      break;
    }
    if (name) names.push(name);
  }
  if (framed && offset === inflated.length && names.length > 0) return names;
  // 兜底：若未来小版本扩展记录尾部，仍保留已验证 `ES` 头部的中文标题段。
  const fallback = inflated
    .subarray(17)
    .toString('utf8')
    .match(/[\u4e00-\u9fff0-9A-Za-z【】\-+≤≥/]{2,}/g);
  return fallback ? [...new Set(fallback)] : [];
}

/**
 * 构建覆盖整帧、左右半幅、四象限与 3×3 重叠局部块的多尺度扫描区域。
 * @param width 原图像素宽度。
 * @param height 原图像素高度。
 * @returns 合法非空裁切区域列表。
 */
export function buildScanRegions(width: number, height: number): CropRegion[] {
  const regions: CropRegion[] = [{ label: 'full', left: 0, top: 0, width, height }];
  const clamp = (label: string, left: number, top: number, w: number, h: number): void => {
    const x = Math.max(0, Math.min(width - 1, Math.floor(left)));
    const y = Math.max(0, Math.min(height - 1, Math.floor(top)));
    const cw = Math.max(1, Math.min(width - x, Math.ceil(w)));
    const ch = Math.max(1, Math.min(height - y, Math.ceil(h)));
    if (cw >= 64 && ch >= 64) regions.push({ label, left: x, top: y, width: cw, height: ch });
  };
  // 左右半幅（含 10% 中央重叠，避免跨中线二维码被截断）。
  clamp('left-half', 0, 0, width * 0.55, height);
  clamp('right-half', width * 0.45, 0, width * 0.55, height);
  // 四象限（含 10% 重叠）。
  clamp('quad-tl', 0, 0, width * 0.55, height * 0.55);
  clamp('quad-tr', width * 0.45, 0, width * 0.55, height * 0.55);
  clamp('quad-bl', 0, height * 0.45, width * 0.55, height * 0.55);
  clamp('quad-br', width * 0.45, height * 0.45, width * 0.55, height * 0.55);
  // 3×3 重叠局部块，用于抓取角落小尺寸贴片二维码。
  const tileW = width * 0.44;
  const tileH = height * 0.44;
  const stepsX = [0, width * 0.28, width * 0.56];
  const stepsY = [0, height * 0.28, height * 0.56];
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      clamp(`tile-r${r}-c${c}`, stepsX[c], stepsY[r], tileW, tileH);
    }
  }
  return regions;
}

/**
 * 使用 jsQR 与 ZXing 双解码器对同一块 RGBA 像素做严格一致比对。
 * @param rgba RGBA 像素缓冲区。
 * @param width 区域宽度。
 * @param height 区域高度。
 * @returns 仅当两套解码器结果完全一致时返回字符串，否则返回 null。
 */
export function dualDecodeRegion(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
): string | null {
  const jsqrText = jsQR(rgba, width, height, { inversionAttempts: 'attemptBoth' })?.data ?? null;
  if (!jsqrText) return null;
  const zxingText = decodeQrWithZxing(rgba, width, height);
  return zxingText === jsqrText ? jsqrText : null;
}

/** 从整图 RGBA 缓冲中直接按行切片裁出子区域，避免循环重复解码原图。 */
function sliceRgba(full: Uint8ClampedArray, fullW: number, region: CropRegion): Uint8ClampedArray {
  if (
    region.left === 0 &&
    region.top === 0 &&
    region.width === fullW &&
    region.height * fullW * 4 === full.length
  ) {
    return full;
  }
  const out = new Uint8ClampedArray(region.width * region.height * 4);
  const rowBytes = region.width * 4;
  for (let y = 0; y < region.height; y++) {
    const start = ((region.top + y) * fullW + region.left) * 4;
    out.set(full.subarray(start, start + rowBytes), y * rowBytes);
  }
  return out;
}

/** 对局部中小区域执行 2× 近邻放大与二值化，提升低清角落小码识别率。 */
function upscaleBinarizeRgba(src: Uint8ClampedArray, w: number, h: number): Uint8ClampedArray {
  const outW = w * 2;
  const out = new Uint8ClampedArray(outW * h * 2 * 4);
  for (let y = 0; y < h; y++) {
    const r0 = y * 2 * outW;
    const r1 = (y * 2 + 1) * outW;
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const v = src[i] + 2 * src[i + 1] + src[i + 2] >= 512 ? 255 : 0;
      for (const base of [r0 + x * 2, r0 + x * 2 + 1, r1 + x * 2, r1 + x * 2 + 1]) {
        const d = base * 4;
        out[d] = out[d + 1] = out[d + 2] = v;
        out[d + 3] = 255;
      }
    }
  }
  return out;
}

/** 对单张图片或视频帧执行一次解码与多区域双解码，返回通过 `ES` 验真的方案列表。 */
export async function scanImageBufferForSchemes(
  imageBytes: Buffer,
): Promise<readonly ScannedSchemeMatch[]> {
  const sourceImageSha256 = createHash('sha256').update(imageBytes).digest('hex');
  const full = await sharp(imageBytes)
    .toColourspace('srgb')
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const fullRgba = new Uint8ClampedArray(full.data);
  const found = new Map<string, ScannedSchemeMatch>();

  for (const region of buildScanRegions(full.info.width, full.info.height)) {
    const crop = sliceRgba(fullRgba, full.info.width, region);
    let text = dualDecodeRegion(crop, region.width, region.height);
    // 仅对局部中小区域执行 2× 放大二值化，避免超大整帧拖慢扫描。
    if (!text && region.width <= 640 && region.height <= 640) {
      const bin = upscaleBinarizeRgba(crop, region.width, region.height);
      text = dualDecodeRegion(bin, region.width * 2, region.height * 2);
    }
    if (!text || found.has(text)) continue;
    const parsed = parseSchemePayload(text);
    if (parsed)
      found.set(parsed.payload, { ...parsed, regionLabel: region.label, sourceImageSha256 });
  }
  return [...found.values()];
}
