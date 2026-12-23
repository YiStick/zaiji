/** @file WCAG 2.1 相对亮度计算、Alpha 合成与保持色相的感知对比度自动护栏。 */
import { hexToOklch, hexToRgb, oklchToHex, rgbToHex } from "./oklch.ts";

/** Design System 2.0 强制对比度底线阈值常量（正文与交互态均留 0.15 安全裕度，严守 WCAG 2.1 ≥ 4.5:1）。 */
export const WCAG_CONTRAST_GUARDRAILS = {
  /** 主正文 --z-text-1 对背景最低对比度（AAA+）。 */
  textPrimary: 10.0,
  /** 次级辅文 --z-text-2 对背景最低对比度。 */
  textSecondary: 5.5,
  /** 弱辅助元信息 --z-text-3 对画布/卡片/侧栏/凹槽/软底最低对比度（WCAG AA + 安全裕度）。 */
  textMuted: 4.65,
  /** 品牌主色文本 --z-brand-primary 对软底与各级表面的最低对比度（WCAG AA + 安全裕度）。 */
  brandText: 4.65,
  /** 实底主操作/危险/强调按钮文字对按钮底色最低对比度（WCAG AA + 安全裕度）。 */
  onBrandButton: 4.65,
  /** 点缀色文本 --z-accent-fg 对表面/画布/点缀软底最低对比度（WCAG AA + 安全裕度）。 */
  accentText: 4.65,
  /** 输入框与交互控件描边对表面最低非文本对比度。 */
  inputBorder: 3.1,
} as const;

/**
 * 计算十六进制颜色的 WCAG 2.1 相对亮度（0..1）。
 * @param hex #RRGGBB 色值。
 * @returns 0（纯黑）到 1（纯白）之间的相对亮度。
 */
export function relativeLuminance(hex: string): number {
  const [r8, g8, b8] = hexToRgb(hex);
  const linearize = (v8: number): number => {
    const v = v8 / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return (
    0.2126 * linearize(r8) + 0.7152 * linearize(g8) + 0.0722 * linearize(b8)
  );
}

/**
 * 计算前景与背景两枚颜色的 WCAG 对比度比值（1..21）。
 * @param fgHex 前景色 #RRGGBB。
 * @param bgHex 背景色 #RRGGBB。
 * @returns 对比度比值（如 15.8）。
 */
export function contrastRatio(fgHex: string, bgHex: string): number {
  const lumA = relativeLuminance(fgHex);
  const lumB = relativeLuminance(bgHex);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * 在锁定 OKLCH 色相的前提下二分搜索最小必要明度调整，确保前景色同时满足一组背景的最低对比度。
 * @param fgHex 初始候选前景色。
 * @param bgHexes 需要同时满足对比度的背景色列表（如 [bgSurface, bgCanvas]）。
 * @param minRatio 最低目标对比度（如 10.0、5.0、4.5）。
 * @param direction 搜索方向：'darker' 向深墨压暗，'lighter' 向亮象牙提亮。
 * @returns 满足对比度护栏的十六进制颜色。
 */
export function ensureContrastAgainstAll(
  fgHex: string,
  bgHexes: readonly string[],
  minRatio: number,
  direction: "darker" | "lighter",
): string {
  const meetsAll = (candidate: string): boolean =>
    bgHexes.every((bg) => contrastRatio(candidate, bg) >= minRatio);

  if (meetsAll(fgHex)) return fgHex;

  const origin = hexToOklch(fgHex);
  let lowL = direction === "darker" ? 0 : origin.l;
  let highL = direction === "darker" ? origin.l : 1;
  let best = direction === "darker" ? "#000000" : "#FFFFFF";

  for (let step = 0; step < 22; step += 1) {
    const midL = (lowL + highL) / 2;
    const candidate = oklchToHex(midL, origin.c, origin.h);
    if (meetsAll(candidate)) {
      best = candidate;
      if (direction === "darker") {
        lowL = midL;
      } else {
        highL = midL;
      }
    } else if (direction === "darker") {
      highL = midL;
    } else {
      lowL = midL;
    }
  }
  return best;
}

/**
 * 按标准 Porter-Duff Source-Over 在 sRGB 空间将半透明前景色合成至不透明背景色。
 * @param fgHex 上层颜色 #RRGGBB。
 * @param alpha 上层不透明度（0..1）。
 * @param bgHex 底层不透明背景色 #RRGGBB。
 * @returns 合成后的 #RRGGBB 色值。
 */
export function compositeHexOver(
  fgHex: string,
  alpha: number,
  bgHex: string,
): string {
  const a = Math.max(0, Math.min(1, alpha));
  const [fr, fg, fb] = hexToRgb(fgHex);
  const [br, bg, bb] = hexToRgb(bgHex);
  return rgbToHex([
    fr * a + br * (1 - a),
    fg * a + bg * (1 - a),
    fb * a + bb * (1 - a),
  ]);
}

/** 经 WCAG 校验的实底按钮/胶囊前景与背景色对。 */
export interface SolidButtonColorPair {
  /** 实底背景色 #RRGGBB。 */
  readonly bg: string;
  /** 匹配该实底的高对比前景色 #RRGGBB（纯白或深墨色）。 */
  readonly fg: string;
}

/**
 * 为实底按钮或胶囊生成满足 WCAG 对比度护栏的背景色与前景色配对。
 * @param bgHex 初始候选背景色 #RRGGBB。
 * @param minRatio 最低对比度（如 4.65）。
 * @param preferWhiteText 为 true 时锁定纯白字并向深色校准背景；为 false 时按相对亮度自动择优白字或深墨字。
 * @param darkInk 深墨前景色候选，默认 #10141E。
 * @returns 满足最低对比度的背景与前景色对。
 */
export function ensureSolidButtonPair(
  bgHex: string,
  minRatio: number,
  preferWhiteText: boolean,
  darkInk = "#10141E",
): SolidButtonColorPair {
  if (preferWhiteText) {
    const safeBg = ensureContrastAgainstAll(
      bgHex,
      ["#FFFFFF"],
      minRatio,
      "darker",
    );
    return { bg: safeBg, fg: "#FFFFFF" };
  }
  const whiteRatio = contrastRatio("#FFFFFF", bgHex);
  const darkRatio = contrastRatio(darkInk, bgHex);
  if (whiteRatio >= darkRatio && whiteRatio >= minRatio) {
    return { bg: bgHex, fg: "#FFFFFF" };
  }
  if (darkRatio > whiteRatio && darkRatio >= minRatio) {
    return { bg: bgHex, fg: darkInk };
  }
  const useWhite = whiteRatio >= darkRatio;
  const fg = useWhite ? "#FFFFFF" : darkInk;
  const safeBg = ensureContrastAgainstAll(
    bgHex,
    [fg],
    minRatio,
    useWhite ? "darker" : "lighter",
  );
  return { bg: safeBg, fg };
}
