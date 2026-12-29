/** @file 双轴外观状态类型、默认基准与本机存储安全解析器（含中性表面基调、字体种类与字体大小）。 */
import { SHIKIGAMI_THEME_ENTRIES } from '@zaiji/game-assets';
import type {
  AppearanceRecipe,
  DensityMode,
  DesignStyleId,
  FontScaleMode,
  FontStyleMode,
  NeutralSurfaceId,
  RadiusMode,
} from '@zaiji/ui';
import {
  FONT_SIZE_PX_DEFAULT,
  STYLE_DEFAULT_RECIPES,
  applyAppearanceToElement,
  clampFontSizePx,
  fontScaleToSizePx,
  getStyleDefaultRecipe,
  isFontScaleMode,
  isFontStyleMode,
  isNeutralSurfaceId,
  normalizeDesignStyleId,
  parseAppearanceRecipe,
  sizePxToFontScale,
} from '@zaiji/ui';
import { syncNativeMainWindowAppearance } from '../services/window-appearance-bridge';

/** 2.0 外观配置持久化键与旧版主题兼容键。 */
export const APPEARANCE_STORAGE_KEY = 'yys-helper.appearance-v2';
export const LEGACY_THEME_STORAGE_KEY = 'yys-helper.theme';

/** 工作台官网绘卷展示策略。 */
export type BannerDisplayMode = 'auto' | 'manual' | 'off';

/** 中性表面偏好模式（auto 跟随当前风格默认中性基调）。 */
export type NeutralSurfacePreference = 'auto' | NeutralSurfaceId;

/** 客户端全局外观状态快照。 */
export interface AppearanceState {
  readonly style: DesignStyleId;
  readonly recipeId: string;
  readonly neutralSurface: NeutralSurfacePreference;
  readonly density: DensityMode;
  readonly radius: RadiusMode;
  /** 全局字体种类（modern / onmyoji / serif / rounded / mono）。 */
  readonly fontStyle: FontStyleMode;
  /** 全局正文字号像素值（12–20px，默认 14px）。 */
  readonly fontSizePx: number;
  /** 全局字体大小缩放档位（由 fontSizePx 派生，兼容既有读取方）。 */
  readonly fontScale: FontScaleMode;
  readonly favoriteIds: readonly string[];
  readonly customRecipes: readonly AppearanceRecipe[];
  readonly bannerMode: BannerDisplayMode;
}

/** 系统默认外观基准状态（现代科技风 + 科技钴蓝 + 随风格中性表面 + 现代无衬线 + 标准字号）。 */
export const DEFAULT_APPEARANCE_STATE: AppearanceState = {
  style: 'glass',
  recipeId: 'system',
  neutralSurface: 'auto',
  density: 'comfortable',
  radius: 'auto',
  fontStyle: 'modern',
  fontSizePx: FONT_SIZE_PX_DEFAULT,
  fontScale: 'md',
  favoriteIds: [],
  customRecipes: [],
  bannerMode: 'auto',
};

function isDensity(val: unknown): val is DensityMode {
  return val === 'dense' || val === 'compact' || val === 'comfortable' || val === 'spacious';
}

function isRadius(val: unknown): val is RadiusMode {
  return val === 'auto' || val === 'sharp' || val === 'medium' || val === 'soft' || val === 'round';
}

/** 解析并规范化存储中的像素字号：优先校验 fontSizePx，缺失或非法时按旧版 fontScale 无损迁移。 */
function resolveStoredFontSizePx(rawSizePx: unknown, rawScale: unknown): number {
  const hasNumericSize =
    (typeof rawSizePx === 'number' && Number.isFinite(rawSizePx)) ||
    (typeof rawSizePx === 'string' &&
      rawSizePx.trim() !== '' &&
      Number.isFinite(Number(rawSizePx)));
  if (hasNumericSize) return clampFontSizePx(rawSizePx);
  if (isFontScaleMode(rawScale)) return fontScaleToSizePx(rawScale);
  return FONT_SIZE_PX_DEFAULT;
}

/** 汇总 3 大风格默认配色、8 套式神对齐配方与用户自定义全部可选配方列表。 */
export function getAllAvailableRecipes(
  customRecipes: readonly AppearanceRecipe[] = [],
): readonly AppearanceRecipe[] {
  const byId = new Map<string, AppearanceRecipe>();
  for (const styleRecipe of Object.values(STYLE_DEFAULT_RECIPES)) {
    byId.set(styleRecipe.id, styleRecipe);
  }
  for (const entry of SHIKIGAMI_THEME_ENTRIES) byId.set(entry.id, entry.recipe);
  for (const custom of customRecipes) byId.set(custom.id, custom);
  return [...byId.values()];
}

function isBannerMode(val: unknown): val is BannerDisplayMode {
  return val === 'auto' || val === 'manual' || val === 'off';
}

/** 校验并清洗来自跨窗口事件或外部输入的外观增量补丁，丢弃非法字段以阻断脏状态污染。 */
export function sanitizeAppearancePatch(raw: unknown): Partial<AppearanceState> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const patch: Record<string, unknown> = {};
  if (r.style === 'glass' || r.style === 'obsidian' || r.style === 'journal') {
    patch.style = normalizeDesignStyleId(r.style);
  }
  if (typeof r.recipeId === 'string' && r.recipeId.trim() && r.recipeId.length <= 64) {
    patch.recipeId = r.recipeId.trim();
  }
  if (r.neutralSurface === 'auto' || isNeutralSurfaceId(r.neutralSurface)) {
    patch.neutralSurface = r.neutralSurface;
  }
  if (isDensity(r.density)) patch.density = r.density;
  if (isRadius(r.radius)) patch.radius = r.radius;
  if (isFontStyleMode(r.fontStyle)) patch.fontStyle = r.fontStyle;
  if (r.fontSizePx !== undefined || r.fontScale !== undefined) {
    const hasSize =
      (typeof r.fontSizePx === 'number' && Number.isFinite(r.fontSizePx)) ||
      (typeof r.fontSizePx === 'string' &&
        r.fontSizePx.trim() !== '' &&
        Number.isFinite(Number(r.fontSizePx)));
    if (hasSize || isFontScaleMode(r.fontScale)) {
      const px = resolveStoredFontSizePx(r.fontSizePx, r.fontScale);
      patch.fontSizePx = px;
      patch.fontScale = sizePxToFontScale(px);
    }
  }
  if (Array.isArray(r.favoriteIds)) {
    patch.favoriteIds = r.favoriteIds
      .filter((id): id is string => typeof id === 'string' && id.length <= 64)
      .slice(0, 200);
  }
  if (Array.isArray(r.customRecipes)) {
    patch.customRecipes = r.customRecipes
      .slice(0, 50)
      .map((item) => parseAppearanceRecipe(item))
      .filter((item): item is AppearanceRecipe => item !== null);
  }
  if (isBannerMode(r.bannerMode)) patch.bannerMode = r.bannerMode;
  return Object.keys(patch).length > 0 ? (patch as Partial<AppearanceState>) : null;
}

/** 从本机存储安全解析外观快照（自动迁移旧版 yys-helper.theme）。 */
export function readAppearanceFromStorage(): AppearanceState {
  if (typeof window === 'undefined') return DEFAULT_APPEARANCE_STATE;
  try {
    const raw = localStorage.getItem(APPEARANCE_STORAGE_KEY);
    if (!raw) {
      const legacy = localStorage.getItem(LEGACY_THEME_STORAGE_KEY);
      if (legacy === 'dream' || legacy === 'phoenix' || legacy === 'fox') {
        return { ...DEFAULT_APPEARANCE_STATE, recipeId: legacy };
      }
      return DEFAULT_APPEARANCE_STATE;
    }
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return DEFAULT_APPEARANCE_STATE;
    }
    const r = parsed as Record<string, unknown>;
    const customRecipes = Array.isArray(r.customRecipes)
      ? r.customRecipes
          .map((item) => parseAppearanceRecipe(item))
          .filter((item): item is AppearanceRecipe => item !== null)
      : [];
    const favoriteIds = Array.isArray(r.favoriteIds)
      ? r.favoriteIds.filter((id): id is string => typeof id === 'string')
      : [];
    const fontSizePx = resolveStoredFontSizePx(r.fontSizePx, r.fontScale);
    return {
      style: normalizeDesignStyleId(r.style),
      recipeId: typeof r.recipeId === 'string' && r.recipeId ? r.recipeId : 'system',
      neutralSurface: isNeutralSurfaceId(r.neutralSurface) ? r.neutralSurface : 'auto',
      density: isDensity(r.density) ? r.density : 'comfortable',
      radius: isRadius(r.radius) ? r.radius : 'auto',
      fontStyle: isFontStyleMode(r.fontStyle) ? r.fontStyle : 'modern',
      fontSizePx,
      fontScale: sizePxToFontScale(fontSizePx),
      favoriteIds,
      customRecipes,
      bannerMode: r.bannerMode === 'manual' || r.bannerMode === 'off' ? r.bannerMode : 'auto',
    };
  } catch {
    return DEFAULT_APPEARANCE_STATE;
  }
}

/** 将外观状态编译并挂载至当前文档根节点（缺省按当前风格自动取专属默认配色）。 */
export function applyAppearanceStateToDocument(state: AppearanceState): void {
  if (typeof document === 'undefined') return;
  const recipes = getAllAvailableRecipes(state.customRecipes);
  const recipe =
    recipes.find((item) => item.id === state.recipeId) ?? getStyleDefaultRecipe(state.style);
  const compiled = applyAppearanceToElement(document.documentElement, {
    style: state.style,
    recipe,
    neutralSurface: state.neutralSurface === 'auto' ? undefined : state.neutralSurface,
    density: state.density,
    radius: state.radius,
    fontStyle: state.fontStyle,
    fontScale: state.fontScale,
    fontSizePx: state.fontSizePx,
  });
  syncNativeMainWindowAppearance(compiled.isDark, compiled.cssVars['--z-bg-canvas']);
}
