/** @file 验证 Alpha 合成、OKLCH/sRGB 解析与 WCAG 2.1 对比度计算及阈值判定的纯函数单测。 */
import { describe, expect, it } from 'vitest';
import {
  compositeLayers,
  compositeOver,
  contrastRatio,
  evaluateContrastThreshold,
  isLargeText,
  parseCssColor,
  relativeLuminance,
  type RgbaColor,
} from '../tools/ui-client/contrast.ts';
import {
  extractGradientStops,
  resolveEffectiveBgCandidates,
} from '../tools/ui-client/gradient-bg.ts';

describe('parseCssColor CSS 颜色解析', () => {
  it('准确解析 rgb/rgba 传统逗号与现代空格斜杠语法', () => {
    expect(parseCssColor('rgb(15, 23, 42)')).toEqual({ r: 15, g: 23, b: 42, a: 1 });
    expect(parseCssColor('rgba(255, 128, 0, 0.5)')).toEqual({ r: 255, g: 128, b: 0, a: 0.5 });
    expect(parseCssColor('rgb(20 40 60 / 80%)')).toEqual({ r: 20, g: 40, b: 60, a: 0.8 });
    expect(parseCssColor('transparent')).toEqual({ r: 0, g: 0, b: 0, a: 0 });
  });

  it('准确解析 #hex 与 color(srgb ...)', () => {
    expect(parseCssColor('#fff')).toEqual({ r: 255, g: 255, b: 255, a: 1 });
    expect(parseCssColor('#2563eb')).toEqual({ r: 37, g: 99, b: 235, a: 1 });
    const srgb = parseCssColor('color(srgb 1 0.5 0 / 0.25)');
    expect(srgb).not.toBeNull();
    expect(srgb!.r).toBeCloseTo(255, 2);
    expect(srgb!.g).toBeCloseTo(127.5, 2);
    expect(srgb!.b).toBeCloseTo(0, 2);
    expect(srgb!.a).toBeCloseTo(0.25, 4);
  });

  it('准确将 oklch 亮/暗端点与半透明通道转为 sRGB', () => {
    const white = parseCssColor('oklch(1 0 0)');
    const black = parseCssColor('oklch(0 0 0 / 0.6)');
    const mid = parseCssColor('oklch(62% 0.18 250 / 50%)');
    expect(white).not.toBeNull();
    expect(white!.r).toBeCloseTo(255, 0);
    expect(white!.g).toBeCloseTo(255, 0);
    expect(white!.b).toBeCloseTo(255, 0);
    expect(black).toEqual({ r: 0, g: 0, b: 0, a: 0.6 });
    expect(mid).not.toBeNull();
    expect(mid!.a).toBeCloseTo(0.5, 4);
    expect(mid!.b).toBeGreaterThan(mid!.r);
  });

  it('对非法输入安全返回 null', () => {
    expect(parseCssColor('')).toBeNull();
    expect(parseCssColor('none')).toBeNull();
    expect(parseCssColor('not-a-color')).toBeNull();
    expect(parseCssColor('#12345')).toBeNull();
  });
});

describe('Porter-Duff Alpha 合成', () => {
  it('50% 黑叠加纯白合成中灰 (127.5)', () => {
    const fg: RgbaColor = { r: 0, g: 0, b: 0, a: 0.5 };
    const bg: RgbaColor = { r: 255, g: 255, b: 255, a: 1 };
    const out = compositeOver(fg, bg);
    expect(out.r).toBeCloseTo(127.5, 2);
    expect(out.g).toBeCloseTo(127.5, 2);
    expect(out.b).toBeCloseTo(127.5, 2);
    expect(out.a).toBeCloseTo(1, 5);
  });

  it('支持沿祖先链多层半透明毛玻璃背景逐层合成', () => {
    const darkCanvas: RgbaColor = { r: 14, g: 19, b: 32, a: 1 };
    const panelLayer: RgbaColor = { r: 255, g: 255, b: 255, a: 0.1 };
    const cardLayer: RgbaColor = { r: 255, g: 255, b: 255, a: 0.2 };
    const merged = compositeLayers([panelLayer, cardLayer], darkCanvas);
    const expectedR = 255 * 0.2 + (255 * 0.1 + 14 * 0.9) * 0.8;
    expect(merged.r).toBeCloseTo(expectedR, 2);
    expect(merged.a).toBeCloseTo(1, 5);
  });

  it('透明层不改变下层有效背景色', () => {
    const canvas: RgbaColor = { r: 242, g: 233, b: 219, a: 1 };
    const merged = compositeLayers([{ r: 0, g: 0, b: 0, a: 0 }], canvas);
    expect(merged).toEqual(canvas);
  });
});

describe('WCAG 2.1 相对亮度与对比度阈值判定', () => {
  it('纯黑与纯白对比度精确为 21:1，同色为 1:1', () => {
    const black: RgbaColor = { r: 0, g: 0, b: 0, a: 1 };
    const white: RgbaColor = { r: 255, g: 255, b: 255, a: 1 };
    expect(relativeLuminance(black)).toBeCloseTo(0, 6);
    expect(relativeLuminance(white)).toBeCloseTo(1, 6);
    expect(contrastRatio(black, white)).toBeCloseTo(21, 3);
    expect(contrastRatio(white, white)).toBeCloseTo(1, 5);
  });

  it('准确计算临界 AA 灰字 (#767676 vs #ffffff ≈ 4.54:1) 并处理半透明前景', () => {
    const gray = parseCssColor('#767676')!;
    const white = parseCssColor('#ffffff')!;
    const ratio = contrastRatio(gray, white);
    expect(ratio).toBeGreaterThan(4.5);
    expect(ratio).toBeLessThan(4.6);

    const semiBlack: RgbaColor = { r: 0, g: 0, b: 0, a: 0.5 };
    expect(contrastRatio(semiBlack, white)).toBeCloseTo(3.98, 1);
  });

  it('准确区分普通文本 (4.5:1) 与大字 (3.0:1) 门槛', () => {
    expect(isLargeText(18, 400)).toBe(true);
    expect(isLargeText(14, 700)).toBe(true);
    expect(isLargeText(14, 'bold')).toBe(true);
    expect(isLargeText(14, 600)).toBe(false);
    expect(isLargeText(13.9, 700)).toBe(false);

    const normalFail = evaluateContrastThreshold(4.2, 14, 400);
    expect(normalFail).toEqual({ ratio: 4.2, threshold: 4.5, isLarge: false, passed: false });

    const normalPass = evaluateContrastThreshold(4.5, 14, 500);
    expect(normalPass).toEqual({ ratio: 4.5, threshold: 4.5, isLarge: false, passed: true });

    const largePass = evaluateContrastThreshold(3.1, 14, 700);
    expect(largePass).toEqual({ ratio: 3.1, threshold: 3.0, isLarge: true, passed: true });

    const largeFail = evaluateContrastThreshold(2.9, 18, 400);
    expect(largeFail).toEqual({ ratio: 2.9, threshold: 3.0, isLarge: true, passed: false });
  });
});

describe('CSS 渐变背景停点提取与保守背景合成', () => {
  it('提取 linear-gradient 停点并覆盖下层浅色底纸', () => {
    const stops = extractGradientStops(
      'linear-gradient(135deg, rgb(196, 54, 43) 0%, rgb(156, 36, 28) 100%)',
    );
    expect(stops).toHaveLength(2);
    const canvas: RgbaColor = { r: 254, g: 251, b: 246, a: 1 };
    const candidates = resolveEffectiveBgCandidates(
      [{ image: 'linear-gradient(135deg, rgb(196, 54, 43) 0%, rgb(156, 36, 28) 100%)' }],
      canvas,
    );
    const white: RgbaColor = { r: 255, g: 255, b: 255, a: 1 };
    const worstRatio = Math.min(...candidates.map((bg) => contrastRatio(white, bg)));
    expect(worstRatio).toBeGreaterThan(5.0);
  });

  it('半透明渐变正确与下层底色合成', () => {
    const canvas: RgbaColor = { r: 255, g: 255, b: 255, a: 1 };
    const candidates = resolveEffectiveBgCandidates(
      [{ image: 'linear-gradient(180deg, rgba(0, 0, 0, 0.5), rgba(0, 0, 0, 0))' }],
      canvas,
    );
    expect(candidates).toHaveLength(1);
    expect(candidates[0].r).toBeCloseTo(127.5, 1);
  });
});
