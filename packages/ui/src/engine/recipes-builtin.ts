/** @file 三大设计风格元数据、9 角色（产品级 6 + 系统级 3）色彩契约与各风格专属默认配方。 */
import {
  normalizeDesignStyleId,
  type DesignStyleId,
  type LegacyDesignStyleId,
} from "../tokens/layout-tokens.ts";
import { mixOklab } from "./oklch.ts";
import type { NeutralSurfaceId } from "./neutral-surfaces.ts";

/** 配色方案的 9 角色种子基因（产品级 6 枚 + 系统级 3 枚；兼容 4/7 基因旧配方缺省自动派生）。 */
export interface AppearanceSeeds {
  /** 【产品级·主色】驱动 10 阶品牌色、主按钮、激活导航、勾选框、进度条与焦点环。 */
  readonly primary: string;
  /** 【产品级·暗部/墨韵】驱动正文墨调倾向、暗色底色相锚点与投影基底。 */
  readonly secondary: string;
  /** 【产品级·点缀】驱动第二强调通道、进度条渐变尾色、特色徽章与图表副色。 */
  readonly accent: string;
  /** 【系统级·表面/素底】亮色纸面与卡片表面色相参考基因（与 surface 同义，保持向后兼容）。 */
  readonly paper: string;
  /** 【产品级·高光】驱动卡片顶缘微光、徽章亮缀与悬浮高光边界。 */
  readonly highlight?: string;
  /** 【产品级·辅色】驱动次级标签、图标辅色与图表协调序列。 */
  readonly muted?: string;
  /** 【产品级·辉光】驱动页面环境光晕与悬浮卡片聚光晕染。 */
  readonly glow?: string;
  /** 【系统级·画布】驱动 L0 页面大背景画布与侧边栏外壳色相锚点（缺省派生自 paper）。 */
  readonly canvas?: string;
  /** 【系统级·表面】驱动 L2 卡片、顶栏玻璃与浮层底面色相锚点（缺省取 paper）。 */
  readonly surface?: string;
  /** 【系统级·描边】驱动卡片边框、分割线与内凹槽底色相锚点（缺省派生自 secondary + paper）。 */
  readonly border?: string;
  /** 可选标准化中性表面基调（slate / zinc / graphite / mist / washi / stone）。 */
  readonly neutral?: NeutralSurfaceId;
}

/** 配色方案来源类型。 */
export type AppearanceRecipeKind = "system" | "preset" | "custom";

/** 单套完整配色配方定义（不含任何游戏业务耦合，可供任意应用扩展）。 */
export interface AppearanceRecipe {
  readonly id: string;
  readonly kind: AppearanceRecipeKind;
  readonly name: string;
  readonly subtitle?: string;
  readonly badge?: string;
  /** 当该配方作为某个设计风格的专属默认配色时标记所属风格。 */
  readonly styleDefaultFor?: DesignStyleId;
  readonly seeds: AppearanceSeeds;
  readonly overrides?: Partial<
    Record<DesignStyleId, Readonly<Record<string, string>>>
  >;
}

/** 单枚 9 角色展示色卡描述（区分产品级与系统级色彩体系）。 */
export interface RecipeColorSwatch {
  readonly key: string;
  readonly label: string;
  readonly group: "product" | "system";
  readonly color: string;
}

/** 三大核心设计风格的展示描述表（第二层：承接统一设计语言，向下绑定各自默认配色）。 */
export const DESIGN_STYLE_META: readonly {
  readonly id: DesignStyleId;
  readonly name: string;
  readonly summary: string;
  readonly isDark: boolean;
  readonly defaultRecipeId: string;
}[] = [
  {
    id: "glass",
    name: "现代科技风",
    summary: "极净冷岩层次 · 精密微描边、轻盈玻璃顶栏与克制科技光影",
    isDark: false,
    defaultRecipeId: "system",
  },
  {
    id: "obsidian",
    name: "极简暗色风",
    summary: "深邃纯炭阶梯 · 1px 玻璃高光边界与极致清晰灰阶文字",
    isDark: true,
    defaultRecipeId: "system-obsidian",
  },
  {
    id: "journal",
    name: "平安京手账",
    summary: "越前和纸温润底蕴 · 细腻纸墨叠层、书签耳签与东方克制留白",
    isDark: false,
    defaultRecipeId: "system-journal",
  },
] as const;

/** 三大设计风格各自的专属默认 9 角色配色方案（第三层：每风格独立默认，式神配色严格对齐）。 */
export const STYLE_DEFAULT_RECIPES: Readonly<
  Record<DesignStyleId, AppearanceRecipe>
> = {
  glass: {
    id: "system",
    kind: "system",
    name: "科技钴蓝",
    subtitle: "现代科技风默认 9 色基准 · 钴蓝、晴空青与冷岩净白",
    badge: "科技默认",
    styleDefaultFor: "glass",
    seeds: {
      primary: "#2563EB",
      accent: "#0EA5E9",
      highlight: "#38BDF8",
      muted: "#64748B",
      glow: "#60A5FA",
      secondary: "#0F172A",
      canvas: "#EDF3FA",
      surface: "#F8FAFC",
      border: "#CBD5E1",
      paper: "#F8FAFC",
      neutral: "slate",
    },
  },
  obsidian: {
    id: "system-obsidian",
    kind: "system",
    name: "曜夜星靛",
    subtitle: "极简暗色风默认 9 色基准 · 星辉靛紫、极光青与深空玄炭",
    badge: "暗色默认",
    styleDefaultFor: "obsidian",
    seeds: {
      primary: "#6366F1",
      accent: "#22D3EE",
      highlight: "#A5B4FC",
      muted: "#818CF8",
      glow: "#38BDF8",
      secondary: "#111629",
      canvas: "#0E1320",
      surface: "#182032",
      border: "#33415E",
      paper: "#F1F5FC",
      neutral: "graphite",
    },
  },
  journal: {
    id: "system-journal",
    kind: "system",
    name: "平安朱墨",
    subtitle: "平安京手账默认 9 色基准 · 鸟居朱砂、鎏金松烟与越前和纸",
    badge: "手账默认",
    styleDefaultFor: "journal",
    seeds: {
      primary: "#C4362B",
      accent: "#D98A2B",
      highlight: "#E6B85C",
      muted: "#8C6D53",
      glow: "#E87A5D",
      secondary: "#2C1E1A",
      canvas: "#F2E9DB",
      surface: "#FAF5EB",
      border: "#D8C8B2",
      paper: "#FAF5EB",
      neutral: "washi",
    },
  },
} as const;

/** 系统安全回退默认配色（指向现代科技风默认「科技钴蓝」）。 */
export const SYSTEM_APPEARANCE_RECIPE: AppearanceRecipe =
  STYLE_DEFAULT_RECIPES.glass;

/** 按设计风格返回该风格专属默认 9 角色配色配方。 */
export function getStyleDefaultRecipe(
  style: DesignStyleId | LegacyDesignStyleId,
): AppearanceRecipe {
  return STYLE_DEFAULT_RECIPES[normalizeDesignStyleId(style)];
}

/** 判断指定配方 ID 是否属于三大风格的默认系统配方（用于切风格时自动联动默认配色）。 */
export function isStyleDefaultRecipeId(id: string): boolean {
  return id === "system" || id === "system-obsidian" || id === "system-journal";
}

/**
 * 解析任意配方的完整 9 角色色卡（6 产品级 + 3 系统级，3×3 整齐展示，缺省字段自动派生）。
 * @param recipe 目标配色配方。
 * @returns 固定 9 枚带分组标签的色卡数组。
 */
export function resolveRecipeSwatches(
  recipe: AppearanceRecipe,
): readonly RecipeColorSwatch[] {
  const s = recipe.seeds;
  const surfaceColor = s.surface ?? s.paper;
  const canvasColor = s.canvas ?? mixOklab(s.primary, s.paper, 0.06);
  const borderColor = s.border ?? mixOklab(s.secondary, surfaceColor, 0.22);
  return [
    { key: "primary", label: "主色", group: "product", color: s.primary },
    { key: "accent", label: "点缀", group: "product", color: s.accent },
    {
      key: "highlight",
      label: "高光",
      group: "product",
      color: s.highlight ?? s.accent,
    },
    {
      key: "muted",
      label: "辅色",
      group: "product",
      color: s.muted ?? s.secondary,
    },
    { key: "glow", label: "辉光", group: "product", color: s.glow ?? s.accent },
    { key: "secondary", label: "暗部", group: "product", color: s.secondary },
    { key: "canvas", label: "画布", group: "system", color: canvasColor },
    { key: "surface", label: "表面", group: "system", color: surfaceColor },
    { key: "border", label: "描边", group: "system", color: borderColor },
  ];
}
