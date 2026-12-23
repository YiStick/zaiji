/** @file OKLCH / OKLab 与 sRGB 感知均匀色彩空间互转及色域裁剪工具。 */

/** 归一化 sRGB 三通道元组 [0..255]。 */
export type RgbTuple = readonly [number, number, number];

/** OKLCH 感知色彩空间坐标（L: 0..1 明度, C: >=0 色度, h: 0..360 色相角）。 */
export interface OklchColor {
  readonly l: number;
  readonly c: number;
  readonly h: number;
}

/** 将十六进制色值解析为 0..255 RGB 元组。@param hex #RRGGBB 或 #RGB。@returns RGB 三元组。 */
export function hexToRgb(hex: string): RgbTuple {
  const raw = hex.trim().replace(/^#/, "");
  const full =
    raw.length === 3
      ? `${raw[0]}${raw[0]}${raw[1]}${raw[1]}${raw[2]}${raw[2]}`
      : raw.slice(0, 6);
  const num = Number.parseInt(full, 16);
  if (Number.isNaN(num)) return [0, 0, 0];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

/** 将 0..255 RGB 元组格式化为大写 #RRGGBB。@param rgb RGB 三元组。@returns 十六进制色值。 */
export function rgbToHex(rgb: RgbTuple): string {
  const toByte = (v: number): string =>
    Math.max(0, Math.min(255, Math.round(v)))
      .toString(16)
      .padStart(2, "0")
      .toUpperCase();
  return `#${toByte(rgb[0])}${toByte(rgb[1])}${toByte(rgb[2])}`;
}

/** 提取适合 CSS rgb(var(--z-*-rgb) / alpha) 语法的空格分隔三通道字符串。@param hex 十六进制色值。@returns 如 "59 92 204"。 */
export function hexToRgbTriplet(hex: string): string {
  const [r, g, b] = hexToRgb(hex);
  return `${r} ${g} ${b}`;
}

/** sRGB 伽马通道转线性光通道。 */
function srgbToLinear(channel255: number): number {
  const v = channel255 / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
}

/** 线性光通道转 sRGB 伽马通道（未截断，供色域边界检测）。 */
function linearToSrgbUnclamped(v: number): number {
  const abs = Math.abs(v);
  const mapped =
    abs <= 0.0031308 ? 12.92 * abs : 1.055 * abs ** (1 / 2.4) - 0.055;
  return v < 0 ? -mapped : mapped;
}

/** OKLCH 直接转换为未裁剪的归一化 sRGB [0..1]。 */
function oklchToUnitSrgb(
  l: number,
  c: number,
  hDeg: number,
): readonly [number, number, number] {
  const rad = (hDeg * Math.PI) / 180;
  const a = c * Math.cos(rad);
  const b = c * Math.sin(rad);

  const l_ = l + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = l - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = l - 0.0894841775 * a - 1.291485548 * b;

  const l3 = l_ * l_ * l_;
  const m3 = m_ * m_ * m_;
  const s3 = s_ * s_ * s_;

  const rLin = 4.0767416621 * l3 - 3.3077115913 * m3 + 0.2309699292 * s3;
  const gLin = -1.2684380046 * l3 + 2.6097574011 * m3 - 0.3413193965 * s3;
  const bLin = -0.0041960863 * l3 - 0.7034186147 * m3 + 1.707614701 * s3;

  return [
    linearToSrgbUnclamped(rLin),
    linearToSrgbUnclamped(gLin),
    linearToSrgbUnclamped(bLin),
  ];
}

/** 判断归一化 sRGB 是否落在标准显示器色域 [0, 1] 内。 */
function inSrgbGamut(unit: readonly [number, number, number]): boolean {
  const eps = 0.0005;
  return (
    unit[0] >= -eps &&
    unit[0] <= 1 + eps &&
    unit[1] >= -eps &&
    unit[1] <= 1 + eps &&
    unit[2] >= -eps &&
    unit[2] <= 1 + eps
  );
}

/** 将十六进制 sRGB 颜色转换为 OKLCH 感知坐标。@param hex #RRGGBB。@returns OKLCH 对象。 */
export function hexToOklch(hex: string): OklchColor {
  const [r8, g8, b8] = hexToRgb(hex);
  const r = srgbToLinear(r8);
  const g = srgbToLinear(g8);
  const b = srgbToLinear(b8);

  const l_ = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m_ = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s_ = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);

  const l = 0.2104542553 * l_ + 0.793617785 * m_ - 0.0040720468 * s_;
  const okA = 1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_;
  const okB = 0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_;

  const c = Math.hypot(okA, okB);
  const rawHue = (Math.atan2(okB, okA) * 180) / Math.PI;
  const h = c < 0.0002 ? 0 : (rawHue + 360) % 360;
  return { l: Math.max(0, Math.min(1, l)), c, h };
}

/** 将 OKLCH 坐标经二分色度裁剪安全转换回十六进制 sRGB（保持色相与明度不偏移）。@param l 0..1 明度。@param c 目标色度。@param h 0..360 色相。@returns #RRGGBB。 */
export function oklchToHex(l: number, c: number, h: number): string {
  const safeL = Math.max(0, Math.min(1, l));
  if (safeL <= 0.001) return "#000000";
  if (safeL >= 0.999) return "#FFFFFF";

  const maxC = Math.max(0, c);
  let unit = oklchToUnitSrgb(safeL, maxC, h);
  if (!inSrgbGamut(unit)) {
    let low = 0;
    let high = maxC;
    for (let step = 0; step < 16; step += 1) {
      const mid = (low + high) / 2;
      const candidate = oklchToUnitSrgb(safeL, mid, h);
      if (inSrgbGamut(candidate)) {
        low = mid;
        unit = candidate;
      } else {
        high = mid;
      }
    }
  }
  return rgbToHex([unit[0] * 255, unit[1] * 255, unit[2] * 255]);
}

/** 在 OKLab 感知空间按权重混合两枚十六进制色值。@param hexA 颜色 A。@param hexB 颜色 B。@param weightA 颜色 A 占比 (0..1)。@returns 混合后 #RRGGBB。 */
export function mixOklab(hexA: string, hexB: string, weightA: number): string {
  const w = Math.max(0, Math.min(1, weightA));
  const a = hexToOklch(hexA);
  const b = hexToOklch(hexB);
  const aRad = (a.h * Math.PI) / 180;
  const bRad = (b.h * Math.PI) / 180;
  const l = a.l * w + b.l * (1 - w);
  const okA = a.c * Math.cos(aRad) * w + b.c * Math.cos(bRad) * (1 - w);
  const okB = a.c * Math.sin(aRad) * w + b.c * Math.sin(bRad) * (1 - w);
  const c = Math.hypot(okA, okB);
  const h =
    c < 0.0002 ? 0 : ((Math.atan2(okB, okA) * 180) / Math.PI + 360) % 360;
  return oklchToHex(l, c, h);
}
