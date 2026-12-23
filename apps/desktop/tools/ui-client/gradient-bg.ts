/** @file CSS 渐变背景停点提取与最保守极值背景合成（消除实色渐变按钮误报同时严守最弱对比度）。 */
import { compositeOver, parseCssColor, relativeLuminance, type RgbaColor } from './contrast.ts';

/** 单层祖先元素的原始背景信息（纯色与可选背景渐变）。 */
export interface RawBackgroundLayer {
  readonly color?: string;
  readonly image?: string;
}

/** 从 CSS linear-gradient / radial-gradient 字符串中提取全部非透明停点颜色。 */
export function extractGradientStops(backgroundImage: string): readonly RgbaColor[] {
  if (!backgroundImage || backgroundImage === 'none') return [];
  const lower = backgroundImage.toLowerCase();
  if (!lower.includes('gradient(')) return [];
  const colorPattern =
    /(?:rgba?\([^)]+\)|color\(\s*srgb\s+[^)]+\)|oklch\([^)]+\)|#[0-9a-f]{3,8}\b)/gi;
  const matches = backgroundImage.match(colorPattern) ?? [];
  const stops: RgbaColor[] = [];
  for (const token of matches) {
    const parsed = parseCssColor(token);
    if (parsed && parsed.a > 0.01) stops.push(parsed);
  }
  return stops;
}

/** 将候选背景集合压缩至亮度极值（最暗 + 最亮），在保持对比度下界精确的同时避免组合爆炸。 */
function keepLuminanceExtrema(colors: readonly RgbaColor[]): readonly RgbaColor[] {
  if (colors.length <= 2) return colors;
  let darkest = colors[0];
  let lightest = colors[0];
  let minLum = relativeLuminance(darkest);
  let maxLum = minLum;
  for (let i = 1; i < colors.length; i += 1) {
    const lum = relativeLuminance(colors[i]);
    if (lum < minLum) {
      minLum = lum;
      darkest = colors[i];
    }
    if (lum > maxLum) {
      maxLum = lum;
      lightest = colors[i];
    }
  }
  return darkest === lightest ? [darkest] : [darkest, lightest];
}

/**
 * 沿祖先链由底向顶合成纯色与渐变背景，返回用于最保守 WCAG 2.1 核验的极值候选背景集。
 * @param layersBottomToTop 由最外层祖先至目标元素自身的背景层列表。
 * @param canvas 最底层不透明画布底色。
 * @returns 1–2 个代表最暗/最亮有效背景的 RgbaColor 列表。
 */
export function resolveEffectiveBgCandidates(
  layersBottomToTop: readonly RawBackgroundLayer[],
  canvas: RgbaColor,
): readonly RgbaColor[] {
  let candidates: readonly RgbaColor[] = [{ r: canvas.r, g: canvas.g, b: canvas.b, a: 1 }];

  for (const layer of layersBottomToTop) {
    if (layer.color) {
      const parsed = parseCssColor(layer.color);
      if (parsed && parsed.a > 0.001) {
        candidates = candidates.map((bg) => compositeOver(parsed, bg));
      }
    }
    if (layer.image) {
      const stops = extractGradientStops(layer.image);
      if (stops.length > 0) {
        const next: RgbaColor[] = [];
        for (const bg of candidates) {
          for (const stop of stops) {
            next.push(compositeOver(stop, bg));
          }
        }
        candidates = keepLuminanceExtrema(next);
      }
    }
  }

  return candidates;
}
