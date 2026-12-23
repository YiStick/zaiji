/** @file @zaiji/ui 8 类分层字体栈（含阴阳师客户端古风与平安雅宋栈）、字风/字号偏好与 12 级文字角色矩阵。 */
export {
  FONT_SCALE_FACTORS,
  FONT_SCALE_PRESETS,
  FONT_SIZE_PX_DEFAULT,
  FONT_SIZE_PX_MAX,
  FONT_SIZE_PX_MIN,
  FONT_SIZE_PX_PRESETS,
  FONT_STYLE_MODES,
  clampFontSizePx,
  fontScaleToSizePx,
  fontSizePxToScaleFactor,
  isFontScaleMode,
  isFontStyleMode,
  sizePxToFontScale,
  type FontScaleMode,
  type FontScalePreset,
  type FontStyleMode,
  type FontStylePreset,
} from "./font-preferences.ts";

/** 分层字体栈 CSS 变量名与回退序列（game 直连客户端原版方正北魏楷书与田氏颜体，serif 提供平安雅宋衬线栈）。 */
export const FONT_FAMILY_TOKENS = {
  sans: "'HarmonyOS Sans SC', 'PingFang SC', 'Microsoft YaHei UI', 'Microsoft YaHei', system-ui, sans-serif",
  numeric:
    "'ZaijiInterNum', 'Inter', 'Segoe UI Variable Display', 'SF Pro Display', var(--z-font-sans)",
  display:
    "'Source Han Serif SC', 'Noto Serif SC', 'Songti SC', 'STSong', 'SimSun', serif",
  serif:
    "'Source Han Serif SC', 'Noto Serif SC', 'Songti SC', 'STSong', 'SimSun', serif",
  game: "'ZaijiOnmyojiUI', 'FZBeiWeiKaiShu-S19', '方正北魏楷书_GBK', 'ZaijiOnmyojiDisplay', 'Tianshi-Yanti', '田氏颜体大字库', 'STKaiti', '华文楷体', 'FZLiBian-S02S', 'Noto Serif SC', serif",
  rarity:
    "'ZaijiOnmyojiDisplay', 'Tianshi-Yanti', '田氏颜体大字库', 'ZaijiOnmyojiUI', 'FZBeiWeiKaiShu-S19', '方正北魏楷书_GBK', 'Cinzel', 'Georgia', serif",
  mono: "'JetBrains Mono', 'Cascadia Mono', 'SFMono-Regular', 'Consolas', monospace",
  rounded:
    "'FZZhunYuan-M02S', 'YouYuan', 'Hiragino Maru Gothic ProN', 'PingFang SC', var(--z-font-sans)",
} as const;

/** 全站允许使用的 4 档标准字重阶梯（禁用 300 Light 与 800/900 Black）。 */
export const FONT_WEIGHT_TOKENS = {
  regular: 400,
  medium: 500,
  semibold: 600,
  bold: 700,
} as const;

/** 12 级排版文字角色标识。 */
export type TypographyRoleId =
  | "kpi"
  | "page"
  | "studio"
  | "section"
  | "card"
  | "group"
  | "body"
  | "control"
  | "data"
  | "help"
  | "meta"
  | "badge";

/** 单个文字角色的精确排版契约。 */
export interface TypographyRoleSpec {
  /** 对应 CSS 字号变量名。 */
  readonly cssVar: `--z-type-${TypographyRoleId}`;
  /** 像素字号。 */
  readonly sizePx: number;
  /** rem 字号字符串。 */
  readonly sizeRem: string;
  /** 默认字重。 */
  readonly weight: 400 | 500 | 600 | 700;
  /** 无单位行高倍率。 */
  readonly lineHeight: number;
  /** 是否强制启用等宽表格数字。 */
  readonly tabularNums: boolean;
}

/** 全站统一 12 级排版角色矩阵（不随三大设计风格漂移）。 */
export const TYPOGRAPHY_SCALE: Readonly<
  Record<TypographyRoleId, TypographyRoleSpec>
> = {
  kpi: {
    cssVar: "--z-type-kpi",
    sizePx: 28,
    sizeRem: "1.75rem",
    weight: 700,
    lineHeight: 1.15,
    tabularNums: true,
  },
  page: {
    cssVar: "--z-type-page",
    sizePx: 26,
    sizeRem: "1.625rem",
    weight: 700,
    lineHeight: 1.3,
    tabularNums: false,
  },
  studio: {
    cssVar: "--z-type-studio",
    sizePx: 20,
    sizeRem: "1.25rem",
    weight: 700,
    lineHeight: 1.3,
    tabularNums: false,
  },
  section: {
    cssVar: "--z-type-section",
    sizePx: 18,
    sizeRem: "1.125rem",
    weight: 600,
    lineHeight: 1.4,
    tabularNums: false,
  },
  card: {
    cssVar: "--z-type-card",
    sizePx: 15,
    sizeRem: "0.9375rem",
    weight: 600,
    lineHeight: 1.45,
    tabularNums: false,
  },
  group: {
    cssVar: "--z-type-group",
    sizePx: 14,
    sizeRem: "0.875rem",
    weight: 600,
    lineHeight: 1.45,
    tabularNums: false,
  },
  body: {
    cssVar: "--z-type-body",
    sizePx: 14,
    sizeRem: "0.875rem",
    weight: 400,
    lineHeight: 1.6,
    tabularNums: false,
  },
  control: {
    cssVar: "--z-type-control",
    sizePx: 13,
    sizeRem: "0.8125rem",
    weight: 500,
    lineHeight: 1.4,
    tabularNums: false,
  },
  data: {
    cssVar: "--z-type-data",
    sizePx: 13,
    sizeRem: "0.8125rem",
    weight: 400,
    lineHeight: 1.45,
    tabularNums: true,
  },
  help: {
    cssVar: "--z-type-help",
    sizePx: 13,
    sizeRem: "0.8125rem",
    weight: 400,
    lineHeight: 1.55,
    tabularNums: false,
  },
  meta: {
    cssVar: "--z-type-meta",
    sizePx: 12,
    sizeRem: "0.75rem",
    weight: 400,
    lineHeight: 1.45,
    tabularNums: true,
  },
  badge: {
    cssVar: "--z-type-badge",
    sizePx: 11,
    sizeRem: "0.6875rem",
    weight: 600,
    lineHeight: 1.25,
    tabularNums: true,
  },
} as const;
