/** @file 真实客户端 23 页视觉、对比度与零抖动门禁的共享契约与常量定义。 */

import type { RawBackgroundLayer } from './gradient-bg.ts';

/** 3 套内置设计风格标识。 */
export type AuditStyleId = 'glass' | 'obsidian' | 'journal';

/** 风格与默认配方组合。 */
export interface StylePreset {
  readonly style: AuditStyleId;
  readonly recipeId: string;
  readonly label: string;
}

/** 视口尺寸档位。 */
export interface ViewportSpec {
  readonly width: number;
  readonly height: number;
}

/** 浏览器端采集的原始可见文本节点色彩样本。 */
export interface RawTextContrastSample {
  readonly selector: string;
  readonly text: string;
  readonly color: string;
  readonly fontSizePx: number;
  readonly fontWeight: string;
  readonly opacity: number;
  readonly bgLayersBottomToTop: readonly RawBackgroundLayer[];
  readonly canvasBg: string;
  readonly inOverlay: boolean;
}

/** 单条对比度违规明细。 */
export interface ContrastViolation {
  readonly context: string;
  readonly selector: string;
  readonly text: string;
  readonly ratio: number;
  readonly threshold: number;
  readonly fg: string;
  readonly bg: string;
  readonly fontSizePx: number;
  readonly fontWeight: string;
  readonly inOverlay: boolean;
}

/** 单条视口横向溢出明细。 */
export interface OverflowViolation {
  readonly viewport: string;
  readonly pageId: string;
  readonly style: AuditStyleId;
  readonly scrollWidth: number;
  readonly clientWidth: number;
  readonly overflowPx: number;
}

/** 几何压扁、同级重叠、双层输入框边框、滚动顶栏遮挡与满宽触发器塌缩违规分类。 */
export type GeometryViolationKind =
  | 'button-squashed'
  | 'sibling-overlap'
  | 'double-border-input'
  | 'topbar-occlusion'
  | 'trigger-collapsed';

/** 单条 DOM 几何或双层边框违规明细。 */
export interface GeometryViolation {
  readonly kind: GeometryViolationKind;
  readonly context: string;
  readonly selector: string;
  readonly detail: string;
}

/** 单次交互或风格切换的抖动与 CLS 测量结果。 */
export interface JitterMeasurement {
  readonly scenario: string;
  readonly cls: number;
  readonly maxWidthDelta: number;
  readonly maxHeightDelta: number;
  readonly passed: boolean;
  readonly detail: string;
}

/** 单项关键交互态实测结果。 */
export interface InteractionResult {
  readonly name: string;
  readonly style: AuditStyleId;
  readonly opened: boolean;
  readonly sampledNodes: number;
  readonly minRatio: number | null;
  readonly violations: readonly ContrastViolation[];
  readonly error?: string;
}

/** 外壳核心区域几何矩形快照。 */
export interface ShellRects {
  readonly shell?: { readonly width: number; readonly height: number };
  readonly sidebar?: { readonly width: number; readonly height: number };
  readonly topbar?: { readonly width: number; readonly height: number };
  readonly main?: { readonly width: number; readonly height: number };
}

/** 全矩阵门禁聚合报告。 */
export interface ClientAuditReport {
  readonly pagesCount: number;
  readonly stylesChecked: readonly AuditStyleId[];
  readonly shikigamiThemesChecked: readonly string[];
  readonly viewportsChecked: readonly ViewportSpec[];
  readonly totalTextSamples: number;
  readonly minMeasuredContrast: number | null;
  readonly contrastViolations: readonly ContrastViolation[];
  readonly overflowViolations: readonly OverflowViolation[];
  readonly geometryViolations: readonly GeometryViolation[];
  readonly jitterResults: readonly JitterMeasurement[];
  readonly interactionResults: readonly InteractionResult[];
  readonly pageErrors: readonly string[];
  readonly consoleErrors: readonly string[];
  readonly missingAssets404: readonly string[];
  readonly ignoredWebglWarnings: readonly string[];
  readonly screenshotsSaved: readonly string[];
}

/** 全部 23 个客户端正式页面稳定编号（与 pageDefinitions 严格一致）。 */
export const ALL_23_PAGE_IDS = [
  'workbench',
  'growth',
  'growth-calendar',
  'realm-card-synthesis',
  'shikigami-recommendations',
  'reading',
  'windows',
  'analysis',
  'lineups',
  'tools',
  'desktop-pet',
  'settings',
  'help',
  'game-assets',
  'soul-calculator',
  'team-presets',
  'soul-analysis',
  'soul-discard',
  'fengmo',
  'virtual-location',
  'lineup-recommendations',
  'lineup-configurations',
  'creator-recommendations',
] as const;

/** 三套设计风格及其专属默认配方。 */
export const THREE_STYLE_PRESETS: readonly StylePreset[] = [
  { style: 'glass', recipeId: 'system', label: 'glass(科技玻璃)' },
  { style: 'obsidian', recipeId: 'system-obsidian', label: 'obsidian(曜夜暗色)' },
  { style: 'journal', recipeId: 'system-journal', label: 'journal(平安手账)' },
] as const;

/** 典型 9 色式神主题抽检（对应仓库 shikigami-themes.json 真实 ID：不知火/SP笼梦祸津神/阿修罗）。 */
export const SHIKIGAMI_SPOTCHECK_RECIPES: ReadonlyArray<{
  readonly recipeId: string;
  readonly style: AuditStyleId;
  readonly label: string;
}> = [
  { recipeId: 'shiranui', style: 'journal', label: 'shiranui(不知火·手账)' },
  { recipeId: 'dream', style: 'obsidian', label: 'dream(SP笼梦祸津神·曜夜)' },
  { recipeId: 'asura', style: 'glass', label: 'asura(阿修罗·玻璃)' },
] as const;

/** 四档视口横向溢出与几何校验尺寸（含 tauri.conf.json 最小窗口 960×620）。 */
export const AUDIT_VIEWPORTS: readonly ViewportSpec[] = [
  { width: 1440, height: 900 },
  { width: 1100, height: 800 },
  { width: 960, height: 620 },
  { width: 900, height: 720 },
] as const;

/** 截图导出的代表性核心页列表（含数据档案 reading 与御魂分析 soul-analysis）。 */
export const SCREENSHOT_CORE_PAGES = [
  'workbench',
  'reading',
  'game-assets',
  'soul-analysis',
  'settings',
  'windows',
  'lineup-configurations',
] as const;
