/** @file 全局字体种类（4 档）与字体大小缩放（4 档）偏好预设及类型守卫。 */

/** 全局排版字风模式：现代无衬线 / 阴阳师原风 / 平安雅宋 / 柔和圆体。 */
export type FontStyleMode = "modern" | "onmyoji" | "serif" | "rounded";

/** 单个字风模式元数据。 */
export interface FontStylePreset {
  /** 唯一标识，写入 html[data-font-style]。 */
  readonly id: FontStyleMode;
  /** 中文展示名。 */
  readonly name: string;
  /** 简短风格与适用场景说明。 */
  readonly summary: string;
}

/** 可切换的 4 档字风模式说明列表。 */
export const FONT_STYLE_MODES: readonly FontStylePreset[] = [
  {
    id: "modern",
    name: "现代无衬线",
    summary: "HarmonyOS / 雅黑无衬线 + 等宽数字，高频测算清晰利落",
  },
  {
    id: "onmyoji",
    name: "阴阳师原风",
    summary:
      "直载客户端原版方正北魏楷书 (uifont.ttf) + 田氏颜体 (uifont2.ttf)，原汁原味还原游戏字感",
  },
  {
    id: "serif",
    name: "平安雅宋",
    summary: "思源宋体 / 传统宋韵衬线，书卷典雅适配和风手账长文阅读",
  },
  {
    id: "rounded",
    name: "柔和圆体",
    summary: "方正准圆 / 幼圆温润字形，柔和轻快适配日常看板与桌崽陪伴",
  },
] as const;

/** 全局字号缩放档位：紧凑 92% / 标准 100% / 舒适 108% / 偏大 116%。 */
export type FontScaleMode = "sm" | "md" | "lg" | "xl";

/** 单个字号缩放档位元数据。 */
export interface FontScalePreset {
  /** 唯一标识，写入 html[data-font-scale]。 */
  readonly id: FontScaleMode;
  /** 中文展示名。 */
  readonly name: string;
  /** 根字号缩放百分比（相对 16px 基准）。 */
  readonly percent: number;
  /** 无单位缩放倍率，同步写入 --z-font-scale。 */
  readonly factor: number;
  /** 适用场景简短说明。 */
  readonly summary: string;
}

/** 可切换的 4 档字号缩放预设。 */
export const FONT_SCALE_PRESETS: readonly FontScalePreset[] = [
  {
    id: "sm",
    name: "紧凑",
    percent: 92,
    factor: 0.92,
    summary: "92% · 紧凑字阶，单屏容纳更多表格与配置项",
  },
  {
    id: "md",
    name: "标准",
    percent: 100,
    factor: 1,
    summary: "100% · 默认基准字阶（正文 14px），兼顾密度与清晰度",
  },
  {
    id: "lg",
    name: "舒适",
    percent: 108,
    factor: 1.08,
    summary: "108% · 略放大文字，长时间查阅更轻松",
  },
  {
    id: "xl",
    name: "偏大",
    percent: 116,
    factor: 1.16,
    summary: "116% · 醒目大字，高分屏与护眼阅读优先",
  },
] as const;

/** 按档位快速索引无单位缩放倍率。 */
export const FONT_SCALE_FACTORS: Readonly<Record<FontScaleMode, number>> = {
  sm: 0.92,
  md: 1,
  lg: 1.08,
  xl: 1.16,
};

/** 像素字号下限（正文最小 12px）。 */
export const FONT_SIZE_PX_MIN = 12;
/** 像素字号上限（正文最大 20px）。 */
export const FONT_SIZE_PX_MAX = 20;
/** 像素字号默认值（正文标准 14px）。 */
export const FONT_SIZE_PX_DEFAULT = 14;
/** 常用像素字号快捷胶囊预设列表。 */
export const FONT_SIZE_PX_PRESETS = [12, 13, 14, 15, 16, 18] as const;

const FONT_SCALE_TO_PX: Readonly<Record<FontScaleMode, number>> = {
  sm: 13,
  md: 14,
  lg: 15,
  xl: 16,
};

/**
 * 将任意外部输入规范化并夹取至 [12, 20] 整数像素字号，非法值回退默认值 14。
 * @param value 待校验的像素字号（支持 number 或数字字符串）。
 * @returns 夹取后的合法整数像素字号。
 */
export function clampFontSizePx(value: unknown): number {
  const parsed =
    typeof value === "number"
      ? value
      : typeof value === "string" && value.trim() !== ""
        ? Number(value)
        : Number.NaN;
  if (!Number.isFinite(parsed)) return FONT_SIZE_PX_DEFAULT;
  return Math.min(
    FONT_SIZE_PX_MAX,
    Math.max(FONT_SIZE_PX_MIN, Math.round(parsed)),
  );
}

/**
 * 将像素字号换算为相对 14px 基准的无单位 --z-font-scale 倍率（保留 4 位小数）。
 * @param px 像素字号（自动夹取至 12–20）。
 * @returns 无单位缩放倍率。
 */
export function fontSizePxToScaleFactor(px: number): number {
  const clamped = clampFontSizePx(px);
  return Number((clamped / FONT_SIZE_PX_DEFAULT).toFixed(4));
}

/**
 * 将旧版 4 档字号缩放枚举无损映射为具体像素字号（sm→13 / md→14 / lg→15 / xl→16）。
 * @param scale 旧版字号缩放档位。
 * @returns 对应整数像素字号。
 */
export function fontScaleToSizePx(scale: FontScaleMode): number {
  return FONT_SCALE_TO_PX[scale];
}

/**
 * 将像素字号归并回最接近的旧版 4 档字号枚举（用于兼容 data-font-scale 属性）。
 * @param px 像素字号。
 * @returns 对应的 FontScaleMode 档位。
 */
export function sizePxToFontScale(px: number): FontScaleMode {
  const clamped = clampFontSizePx(px);
  if (clamped <= 13) return "sm";
  if (clamped === 14) return "md";
  if (clamped === 15) return "lg";
  return "xl";
}

/**
 * 判断任意外部值是否为合法的 FontStyleMode。
 * @param val 待校验值（如 URL 参数或本地存储读取结果）。
 * @returns 是否合法字风标识。
 */
export function isFontStyleMode(val: unknown): val is FontStyleMode {
  return (
    val === "modern" ||
    val === "onmyoji" ||
    val === "serif" ||
    val === "rounded"
  );
}

/**
 * 判断任意外部值是否为合法的 FontScaleMode。
 * @param val 待校验值（如 URL 参数或本地存储读取结果）。
 * @returns 是否合法字号缩放档位。
 */
export function isFontScaleMode(val: unknown): val is FontScaleMode {
  return val === "sm" || val === "md" || val === "lg" || val === "xl";
}
