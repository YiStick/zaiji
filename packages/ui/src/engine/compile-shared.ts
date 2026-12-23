/** @file 双轴 OKLCH 编译器共享辅助：状态色、主题联动图表色、动效性格与 9 角色系统/产品色校准。 */
import {
  CHART_PALETTE_DARK,
  CHART_PALETTE_LIGHT,
  SEMANTIC_STATUS_COLORS,
  STYLE_MOTION_PRESETS,
} from "../tokens/elevation-motion-tokens.ts";
import type { DesignStyleId } from "../tokens/layout-tokens.ts";
import {
  WCAG_CONTRAST_GUARDRAILS,
  ensureContrastAgainstAll,
} from "./contrast.ts";
import { hexToOklch, mixOklab, oklchToHex } from "./oklch.ts";
import type { AppearanceSeeds } from "./recipes-builtin.ts";

/** 经过全表面 WCAG 校验的三级文本墨阶。 */
export interface CalibratedTextScale {
  /** 主正文 --z-text-1（≥ 10.0:1）。 */
  readonly text1: string;
  /** 次级辅文 --z-text-2（≥ 5.5:1）。 */
  readonly text2: string;
  /** 弱辅助元信息 --z-text-3（≥ 4.65:1）。 */
  readonly text3: string;
}

/** 从 9 角色种子中归一提取出的系统级表面参考色（画布/表面/描边/暗部色相）。 */
export interface ResolvedSystemSeeds {
  readonly canvasSeed: string;
  readonly surfaceSeed: string;
  readonly borderSeed: string;
  readonly inkHue: number;
  readonly highlightHex: string;
  readonly mutedHex: string;
  readonly glowHex: string;
}

/**
 * 提取 9 角色配色中的系统级表面参考色与产品级扩展角色（兼容 4/7 基因旧配方自动推导）。
 * @param seeds 配色种子基因。
 * @returns 归一后的系统级与产品级参考色。
 */
export function resolveSystemSeeds(
  seeds: AppearanceSeeds,
): ResolvedSystemSeeds {
  const surfaceSeed = seeds.surface ?? seeds.paper;
  const canvasSeed = seeds.canvas ?? mixOklab(seeds.primary, seeds.paper, 0.06);
  const borderSeed =
    seeds.border ?? mixOklab(seeds.secondary, surfaceSeed, 0.22);
  const secOk = hexToOklch(seeds.secondary);
  const priOk = hexToOklch(seeds.primary);
  const inkHue = secOk.c > 0.01 ? secOk.h : priOk.h;
  return {
    canvasSeed,
    surfaceSeed,
    borderSeed,
    inkHue,
    highlightHex: seeds.highlight ?? seeds.accent,
    mutedHex: seeds.muted ?? mixOklab(seeds.secondary, surfaceSeed, 0.52),
    glowHex: seeds.glow ?? seeds.accent,
  };
}

/**
 * 构建状态语义色、主题协同 8 色图表色与风格动效性格 CSS 变量子集。
 * @param style 当前归一化设计风格。
 * @param isDark 是否暗色风格。
 * @param themeChartSeeds 可选主题前 4 色（主色/点缀/高光/辅色），使图表也随主题配色联动。
 * @returns 共享 CSS 变量字典。
 */
export function buildSharedStyleVars(
  style: DesignStyleId,
  isDark: boolean,
  themeChartSeeds?: readonly [string, string, string, string],
): Readonly<Record<string, string>> {
  const status = isDark
    ? SEMANTIC_STATUS_COLORS.dark
    : SEMANTIC_STATUS_COLORS.light;
  const baseCharts = isDark ? CHART_PALETTE_DARK : CHART_PALETTE_LIGHT;
  const charts = themeChartSeeds
    ? [
        themeChartSeeds[0],
        themeChartSeeds[1],
        themeChartSeeds[2],
        themeChartSeeds[3],
        baseCharts[4],
        baseCharts[5],
        baseCharts[6],
        baseCharts[7],
      ]
    : baseCharts;
  const motion = STYLE_MOTION_PRESETS[style];

  return {
    "--z-success-fg": status.success.fg,
    "--z-success-bg": status.success.bg,
    "--z-success-bd": status.success.bd,
    "--z-warning-fg": status.warning.fg,
    "--z-warning-bg": status.warning.bg,
    "--z-warning-bd": status.warning.bd,
    "--z-danger-fg": status.danger.fg,
    "--z-danger-bg": status.danger.bg,
    "--z-danger-bd": status.danger.bd,
    "--z-info-fg": status.info.fg,
    "--z-info-bg": status.info.bg,
    "--z-info-bd": status.info.bd,
    "--z-chart-1": charts[0],
    "--z-chart-2": charts[1],
    "--z-chart-3": charts[2],
    "--z-chart-4": charts[3],
    "--z-chart-5": charts[4],
    "--z-chart-6": charts[5],
    "--z-chart-7": charts[6],
    "--z-chart-8": charts[7],
    "--z-motion-enter-dur": `${motion.enterMs}ms`,
    "--z-motion-exit-dur": `${motion.exitMs}ms`,
    "--z-motion-ease-enter": motion.easeEnter,
    "--z-motion-ease-exit": motion.easeExit,
  };
}

/**
 * 统一在全部页面表面（含画布/侧栏/卡片/凹槽/浮层/软底与光晕峰值）上校准三级正文墨阶。
 * @param seeds 三级初始候选色 [text1, text2, text3]。
 * @param surfaces 全部需保证对比度的背景表面列表。
 * @param isDark 是否暗色风格。
 * @returns 满足 WCAG 护栏的三级墨阶色值。
 */
export function buildCalibratedTextScale(
  seeds: readonly [string, string, string],
  surfaces: readonly string[],
  isDark: boolean,
): CalibratedTextScale {
  const dir = isDark ? "lighter" : "darker";
  return {
    text1: ensureContrastAgainstAll(
      seeds[0],
      surfaces,
      WCAG_CONTRAST_GUARDRAILS.textPrimary,
      dir,
    ),
    text2: ensureContrastAgainstAll(
      seeds[1],
      surfaces,
      WCAG_CONTRAST_GUARDRAILS.textSecondary,
      dir,
    ),
    text3: ensureContrastAgainstAll(
      seeds[2],
      surfaces,
      WCAG_CONTRAST_GUARDRAILS.textMuted,
      dir,
    ),
  };
}

/** 生成主操作按钮悬停态与按压态色值（保持白字高可读性）。 */
export function buildBrandButtonStates(
  brandBtnBg: string,
  isDark: boolean,
): { readonly hover: string; readonly active: string } {
  const ok = hexToOklch(brandBtnBg);
  const hoverRaw = isDark
    ? oklchToHex(Math.min(0.66, ok.l + 0.05), Math.min(0.22, ok.c + 0.01), ok.h)
    : oklchToHex(
        Math.max(0.3, ok.l - 0.045),
        Math.min(0.22, ok.c + 0.01),
        ok.h,
      );
  const hover = ensureContrastAgainstAll(
    hoverRaw,
    ["#FFFFFF"],
    WCAG_CONTRAST_GUARDRAILS.onBrandButton,
    "darker",
  );
  const active = ensureContrastAgainstAll(
    oklchToHex(Math.max(0.24, ok.l - 0.09), ok.c, ok.h),
    ["#FFFFFF"],
    WCAG_CONTRAST_GUARDRAILS.onBrandButton,
    "darker",
  );
  return { hover, active };
}

/** 编译扩展产品级角色基因（highlight 高光、muted 辅色与 glow 辉光）为语义 CSS 变量。 */
export function buildExtendedSeedVars(
  resolved: ResolvedSystemSeeds,
  bgSurface: string,
  isDark: boolean,
): Readonly<Record<string, string>> {
  const { highlightHex, mutedHex, glowHex } = resolved;
  return {
    "--z-highlight-solid": highlightHex,
    "--z-highlight-soft-bg": mixOklab(
      highlightHex,
      bgSurface,
      isDark ? 0.18 : 0.15,
    ),
    "--z-muted-solid": mutedHex,
    "--z-muted-soft-bg": mixOklab(mutedHex, bgSurface, isDark ? 0.18 : 0.12),
    "--z-glow-color": glowHex,
  };
}
