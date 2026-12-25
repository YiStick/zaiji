/** @file @zaiji/ui 全局 11 阶 Z-Index 堆叠栈、动效时长/曲线/三风格性格与 8 色定性图表色板。 */
import type { DesignStyleId } from "./layout-tokens.ts";

/** 全局 11 阶 Z-Index 命名令牌表（清晰隔离页内吸顶 sticky、应用顶栏 topbar 与应用侧栏 sidebar）。 */
export const Z_INDEX_TOKENS = {
  base: 0,
  raised: 10,
  sticky: 100,
  topbar: 150,
  sidebar: 200,
  drawer: 400,
  dialog: 500,
  popover: 600,
  tour: 650,
  tooltip: 700,
  toast: 800,
} as const;

/** Z-Index 阶梯键名联合类型。 */
export type ZIndexLayerKey = keyof typeof Z_INDEX_TOKENS;

/** 4 档标准动效时长令牌（单位 ms）。 */
export const MOTION_DURATION_MS = {
  instant: 80,
  fast: 150,
  normal: 220,
  slow: 320,
} as const;

/** 4 条标准合成层缓动贝塞尔曲线。 */
export const MOTION_EASING_TOKENS = {
  standard: "cubic-bezier(0.2, 0, 0, 1)",
  enter: "cubic-bezier(0.22, 1, 0.36, 1)",
  exit: "cubic-bezier(0.4, 0, 1, 1)",
  spring: "cubic-bezier(0.34, 1.56, 0.64, 1)",
} as const;

/** 单个设计风格的动效性格参数规格。 */
export interface StyleMotionSpec {
  /** 浮层与容器入场时长（ms）。 */
  readonly enterMs: number;
  /** 浮层与容器退场时长（ms）。 */
  readonly exitMs: number;
  /** 入场缓动曲线。 */
  readonly easeEnter: string;
  /** 退场缓动曲线。 */
  readonly easeExit: string;
}

/** 三大设计风格的动效性格预设表（glass 轻盈流光 / obsidian 利落精准 / journal 实体弹性）。 */
export const STYLE_MOTION_PRESETS: Readonly<
  Record<DesignStyleId, StyleMotionSpec>
> = {
  glass: {
    enterMs: 220,
    exitMs: 160,
    easeEnter: MOTION_EASING_TOKENS.enter,
    easeExit: MOTION_EASING_TOKENS.exit,
  },
  obsidian: {
    enterMs: 185,
    exitMs: 135,
    easeEnter: MOTION_EASING_TOKENS.standard,
    easeExit: MOTION_EASING_TOKENS.exit,
  },
  journal: {
    enterMs: 230,
    exitMs: 150,
    easeEnter: MOTION_EASING_TOKENS.spring,
    easeExit: MOTION_EASING_TOKENS.exit,
  },
} as const;

/** 亮色模式（glass / journal）8 色数据可视化定性色板。 */
export const CHART_PALETTE_LIGHT: readonly [
  string,
  string,
  string,
  string,
  string,
  string,
  string,
  string,
] = [
  "#3B5CCC",
  "#149E7A",
  "#D98218",
  "#D13D5C",
  "#7E4FD6",
  "#1687B8",
  "#D95D39",
  "#659B28",
] as const;

/** 暗色模式（obsidian）8 色数据可视化定性色板。 */
export const CHART_PALETTE_DARK: readonly [
  string,
  string,
  string,
  string,
  string,
  string,
  string,
  string,
] = [
  "#6B8CFF",
  "#3EDBA9",
  "#F6B64E",
  "#FF758F",
  "#B18CFF",
  "#4CC3F7",
  "#FF926B",
  "#9ED957",
] as const;

/** 亮/暗双模式独立校准的四类语义状态色（前景/背景/边框）。 */
export const SEMANTIC_STATUS_COLORS = {
  light: {
    success: { fg: "#146C53", bg: "#E6F7F1", bd: "#9BE0C8" },
    warning: { fg: "#965607", bg: "#FEF5E6", bd: "#F5CE8C" },
    danger: { fg: "#B82635", bg: "#FDECEE", bd: "#F7B2BA" },
    info: { fg: "#1D5BB8", bg: "#EBF3FE", bd: "#ADC9FA" },
  },
  dark: {
    success: { fg: "#6CE0B8", bg: "#13312A", bd: "#235E4E" },
    warning: { fg: "#F7C266", bg: "#332512", bd: "#6B4C1F" },
    danger: { fg: "#FF8593", bg: "#38161D", bd: "#752B39" },
    info: { fg: "#7EB6FF", bg: "#152742", bd: "#2B4E82" },
  },
} as const;
