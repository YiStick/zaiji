/** @file CSS 颜色解析、Porter-Duff Alpha 合成与 WCAG 2.1 对比度计算纯函数模块。 */

/** 标准 sRGB + Alpha 颜色通道结构（RGB 为 0–255 浮点，Alpha 为 0–1）。 */
export interface RgbaColor {
  /** 红色通道（0–255）。 */
  readonly r: number;
  /** 绿色通道（0–255）。 */
  readonly g: number;
  /** 蓝色通道（0–255）。 */
  readonly b: number;
  /** 不透明度通道（0–1）。 */
  readonly a: number;
}

/** WCAG 2.1 对比度判定结果。 */
export interface ContrastEvaluation {
  /** 精确对比度比值（1–21）。 */
  readonly ratio: number;
  /** 适用门槛：大字 3.0，普通文本 4.5。 */
  readonly threshold: number;
  /** 是否满足大字口径（>=18px 或 >=14px 粗体）。 */
  readonly isLarge: boolean;
  /** 是否达到 AA 门槛。 */
  readonly passed: boolean;
}

/** 限制数值在指定闭区间内。 */
function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** 解析不透明度字符串（支持小数与百分比）。 */
function parseAlpha(raw: string | undefined): number {
  if (!raw) return 1;
  const trimmed = raw.trim();
  if (trimmed.endsWith('%')) {
    const pct = Number.parseFloat(trimmed.slice(0, -1));
    return Number.isFinite(pct) ? clamp(pct / 100, 0, 1) : 1;
  }
  const num = Number.parseFloat(trimmed);
  return Number.isFinite(num) ? clamp(num, 0, 1) : 1;
}

/** 解析单个 RGB 通道（支持 0–255 或百分比）。 */
function parseRgbChannel(token: string): number | null {
  const trimmed = token.trim();
  if (trimmed.endsWith('%')) {
    const pct = Number.parseFloat(trimmed.slice(0, -1));
    return Number.isFinite(pct) ? clamp((pct / 100) * 255, 0, 255) : null;
  }
  const num = Number.parseFloat(trimmed);
  return Number.isFinite(num) ? clamp(num, 0, 255) : null;
}

/** 将线性 sRGB 通道（0–1）转为编码 sRGB（0–255）。 */
function linearToSrgb255(linear: number): number {
  const c = clamp(linear, 0, 1);
  const encoded = c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
  return clamp(encoded * 255, 0, 255);
}

/** 将 OKLCH（L 0–1，C >=0，H 角度）转换为 sRGB RgbaColor。 */
function oklchToRgba(l: number, c: number, hDeg: number, a: number): RgbaColor {
  const hRad = (hDeg * Math.PI) / 180;
  const okA = c * Math.cos(hRad);
  const okB = c * Math.sin(hRad);
  const lCube = Math.pow(l + 0.3963377774 * okA + 0.2158037573 * okB, 3);
  const mCube = Math.pow(l - 0.1055613458 * okA - 0.0638541728 * okB, 3);
  const sCube = Math.pow(l - 0.0894841775 * okA - 1.291485548 * okB, 3);
  const linR = +4.0767416621 * lCube - 3.3077115913 * mCube + 0.2309699292 * sCube;
  const linG = -1.2684380046 * lCube + 2.6097574011 * mCube - 0.3413193965 * sCube;
  const linB = -0.0041960863 * lCube - 0.7034186147 * mCube + 1.707614701 * sCube;
  return {
    r: linearToSrgb255(linR),
    g: linearToSrgb255(linG),
    b: linearToSrgb255(linB),
    a: clamp(a, 0, 1),
  };
}

/** 解析 Hex 颜色字符串（支持 3/4/6/8 位）。 */
function parseHexColor(hex: string): RgbaColor | null {
  const raw = hex.slice(1).trim();
  if (raw.length === 3 || raw.length === 4) {
    const r = Number.parseInt(raw[0] + raw[0], 16);
    const g = Number.parseInt(raw[1] + raw[1], 16);
    const b = Number.parseInt(raw[2] + raw[2], 16);
    const a = raw.length === 4 ? Number.parseInt(raw[3] + raw[3], 16) / 255 : 1;
    return Number.isNaN(r + g + b + a) ? null : { r, g, b, a };
  }
  if (raw.length === 6 || raw.length === 8) {
    const r = Number.parseInt(raw.slice(0, 2), 16);
    const g = Number.parseInt(raw.slice(2, 4), 16);
    const b = Number.parseInt(raw.slice(4, 6), 16);
    const a = raw.length === 8 ? Number.parseInt(raw.slice(6, 8), 16) / 255 : 1;
    return Number.isNaN(r + g + b + a) ? null : { r, g, b, a };
  }
  return null;
}

/**
 * 解析计算态 CSS 颜色（支持 rgb/rgba、color(srgb ...)、oklch(...)、#hex、transparent）。
 * @param raw 浏览器 getComputedStyle 返回的原始颜色文本。
 * @returns 解析成功的 RgbaColor，无法识别时返回 null。
 */
export function parseCssColor(raw: string): RgbaColor | null {
  const input = raw.trim().toLowerCase();
  if (!input || input === 'none') return null;
  if (input === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
  if (input.startsWith('#')) return parseHexColor(input);

  const rgbMatch = /^rgba?\(\s*([^)]+)\s*\)$/.exec(input);
  if (rgbMatch) {
    const body = rgbMatch[1].replace(/\s*\/\s*/, ' / ');
    const [channelsPart, alphaPart] = body.split(' / ');
    const tokens = channelsPart.includes(',')
      ? channelsPart.split(',').map((s) => s.trim())
      : channelsPart.trim().split(/\s+/);
    if (tokens.length < 3) return null;
    const r = parseRgbChannel(tokens[0]);
    const g = parseRgbChannel(tokens[1]);
    const b = parseRgbChannel(tokens[2]);
    if (r === null || g === null || b === null) return null;
    const a = parseAlpha(alphaPart ?? tokens[3]);
    return { r, g, b, a };
  }

  const srgbMatch = /^color\(\s*srgb\s+([^)]+)\s*\)$/.exec(input);
  if (srgbMatch) {
    const [channelsPart, alphaPart] = srgbMatch[1].split('/');
    const tokens = channelsPart.trim().split(/\s+/);
    if (tokens.length < 3) return null;
    const nums = tokens.slice(0, 3).map((t) => Number.parseFloat(t));
    if (nums.some((n) => !Number.isFinite(n))) return null;
    return {
      r: clamp(nums[0] * 255, 0, 255),
      g: clamp(nums[1] * 255, 0, 255),
      b: clamp(nums[2] * 255, 0, 255),
      a: parseAlpha(alphaPart),
    };
  }

  const oklchMatch = /^oklch\(\s*([^)]+)\s*\)$/.exec(input);
  if (oklchMatch) {
    const [channelsPart, alphaPart] = oklchMatch[1].split('/');
    const tokens = channelsPart.trim().split(/\s+/);
    if (tokens.length < 3) return null;
    const lRaw = tokens[0];
    const l = lRaw.endsWith('%') ? Number.parseFloat(lRaw) / 100 : Number.parseFloat(lRaw);
    const c = Number.parseFloat(tokens[1]);
    const h = tokens[2] === 'none' ? 0 : Number.parseFloat(tokens[2]);
    if (!Number.isFinite(l) || !Number.isFinite(c) || !Number.isFinite(h)) return null;
    return oklchToRgba(clamp(l, 0, 1), Math.max(0, c), h, parseAlpha(alphaPart));
  }
  return null;
}

/**
 * 标准 Porter-Duff Source-Over Alpha 合成（前景覆盖在背景上）。
 * @param foreground 上层前景色。
 * @param background 下层背景色。
 * @returns 合成后的有效 RgbaColor。
 */
export function compositeOver(foreground: RgbaColor, background: RgbaColor): RgbaColor {
  const fa = clamp(foreground.a, 0, 1);
  const ba = clamp(background.a, 0, 1);
  const outA = fa + ba * (1 - fa);
  if (outA <= 0) return { r: 0, g: 0, b: 0, a: 0 };
  return {
    r: (foreground.r * fa + background.r * ba * (1 - fa)) / outA,
    g: (foreground.g * fa + background.g * ba * (1 - fa)) / outA,
    b: (foreground.b * fa + background.b * ba * (1 - fa)) / outA,
    a: outA,
  };
}

/**
 * 将由底向顶排列的多层背景色依次合成到不透明画布底色上。
 * @param layersBottomToTop 由最外层祖先至目标元素自身的背景色数组。
 * @param canvas 最底层不透明画布底色，默认纯白。
 * @returns 最终不透明有效背景色。
 */
export function compositeLayers(
  layersBottomToTop: readonly RgbaColor[],
  canvas: RgbaColor = { r: 255, g: 255, b: 255, a: 1 },
): RgbaColor {
  let current: RgbaColor = { r: canvas.r, g: canvas.g, b: canvas.b, a: 1 };
  for (const layer of layersBottomToTop) {
    if (layer.a <= 0) continue;
    current = compositeOver(layer, current);
  }
  return current;
}

/**
 * 计算 WCAG 2.1 相对亮度（0 为纯黑，1 为纯白）。
 * @param color 合成后的不透明 sRGB 颜色。
 * @returns 相对亮度数值。
 */
export function relativeLuminance(color: RgbaColor): number {
  const toLinear = (channel255: number): number => {
    const s = clamp(channel255 / 255, 0, 1);
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(color.r) + 0.7152 * toLinear(color.g) + 0.0722 * toLinear(color.b);
}

/**
 * 计算前景色与有效背景色之间的 WCAG 2.1 对比度比值（支持半透明前景先合成）。
 * @param foreground 文本前景色。
 * @param background 已合成的不透明背景色。
 * @returns 对比度比值（1–21）。
 */
export function contrastRatio(foreground: RgbaColor, background: RgbaColor): number {
  const opaqueBg: RgbaColor =
    background.a < 1 ? compositeOver(background, { r: 255, g: 255, b: 255, a: 1 }) : background;
  const effectiveFg = foreground.a < 1 ? compositeOver(foreground, opaqueBg) : foreground;
  const l1 = relativeLuminance(effectiveFg);
  const l2 = relativeLuminance(opaqueBg);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * 判定字号与字重是否符合大字对比度门槛（>=18px 或 >=14px 粗体）。
 * @param fontSizePx 计算态字号（px）。
 * @param fontWeight 计算态字重（数字或关键字）。
 * @returns 属于大字口径返回 true。
 */
export function isLargeText(fontSizePx: number, fontWeight: number | string): boolean {
  const numericWeight =
    typeof fontWeight === 'number'
      ? fontWeight
      : fontWeight === 'bold' || fontWeight === 'bolder'
        ? 700
        : Number.parseInt(fontWeight, 10) || 400;
  return fontSizePx >= 18 || (fontSizePx >= 14 && numericWeight >= 700);
}

/**
 * 依据 WCAG 2.1 AA 标准评估实测对比度是否达标。
 * @param ratio 实测对比度比值。
 * @param fontSizePx 计算态字号（px）。
 * @param fontWeight 计算态字重。
 * @returns 含阈值与通过状态的判定结果。
 */
export function evaluateContrastThreshold(
  ratio: number,
  fontSizePx: number,
  fontWeight: number | string,
): ContrastEvaluation {
  const isLarge = isLargeText(fontSizePx, fontWeight);
  const threshold = isLarge ? 3.0 : 4.5;
  return { ratio, threshold, isLarge, passed: ratio >= threshold };
}
