/** @file 双轴外观全局真源：管理三风格、种子配方、中性表面、密度圆角、字体配置与三窗口实时同步。 */
import { useSyncExternalStore } from 'react';
import { emit } from '@tauri-apps/api/event';
import {
  FONT_SIZE_PX_DEFAULT,
  SYSTEM_APPEARANCE_RECIPE,
  clampFontSizePx,
  fontScaleToSizePx,
  getStyleDefaultRecipe,
  isFontScaleMode,
  isStyleDefaultRecipeId,
  sizePxToFontScale,
  type DesignStyleId,
  type FontScaleMode,
  type FontStyleMode,
} from '@zaiji/ui';
import type { AppearanceState, BannerDisplayMode } from './appearance-storage';
import {
  APPEARANCE_STORAGE_KEY,
  DEFAULT_APPEARANCE_STATE,
  LEGACY_THEME_STORAGE_KEY,
  applyAppearanceStateToDocument,
  getAllAvailableRecipes,
  readAppearanceFromStorage,
  sanitizeAppearancePatch,
} from './appearance-storage';
import {
  APPEARANCE_SYNC_EVENT,
  ensureAppearanceWatchers,
  teardownAppearanceWatchers,
} from './appearance-sync-watcher';

export {
  APPEARANCE_STORAGE_KEY,
  LEGACY_THEME_STORAGE_KEY,
  getAllAvailableRecipes,
  readAppearanceFromStorage,
  sanitizeAppearancePatch,
};
export type { AppearanceState, BannerDisplayMode };

let currentState: AppearanceState = readAppearanceFromStorage();
let serializedCurrentState = JSON.stringify(currentState);
const listeners = new Set<() => void>();

function notifyListeners(): void {
  applyAppearanceStateToDocument(currentState);
  for (const fn of listeners) fn();
}

/** 获取当前内存中的外观状态快照。 */
export function getAppearanceSnapshot(): AppearanceState {
  return currentState;
}

/** 将字体补丁统一归一化，保持 fontSizePx 与派生字段 fontScale 始终同步。 */
function normalizeFontPatch(patch: Partial<AppearanceState>): Partial<AppearanceState> {
  if (patch.fontSizePx !== undefined) {
    const fontSizePx = clampFontSizePx(patch.fontSizePx);
    return { ...patch, fontSizePx, fontScale: sizePxToFontScale(fontSizePx) };
  }
  if (patch.fontScale !== undefined && isFontScaleMode(patch.fontScale)) {
    const fontSizePx = fontScaleToSizePx(patch.fontScale);
    return { ...patch, fontSizePx, fontScale: patch.fontScale };
  }
  return patch;
}

/** 被动接收跨窗口 Tauri 事件时仅更新内存态与 DOM，不重复回写 localStorage 防止多窗存储事件风暴。 */
function applyPassiveAppearancePatch(patch: Partial<AppearanceState>): void {
  const nextState = { ...currentState, ...normalizeFontPatch(patch) };
  const nextSerialized = JSON.stringify(nextState);
  if (nextSerialized === serializedCurrentState) return;
  currentState = nextState;
  serializedCurrentState = nextSerialized;
  notifyListeners();
}

/** 更新全局外观配置，自动同步 localStorage、旧主题键与可选跨窗口广播。 */
export function updateAppearanceState(patch: Partial<AppearanceState>, broadcast = true): void {
  currentState = { ...currentState, ...normalizeFontPatch(patch) };
  serializedCurrentState = JSON.stringify(currentState);
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(APPEARANCE_STORAGE_KEY, serializedCurrentState);
      if (
        currentState.recipeId === 'dream' ||
        currentState.recipeId === 'phoenix' ||
        currentState.recipeId === 'fox'
      ) {
        localStorage.setItem(LEGACY_THEME_STORAGE_KEY, currentState.recipeId);
      }
    } catch {
      /* 存储受限时保持内存态生效。 */
    }
    if (broadcast && Object.hasOwn(window, '__TAURI_INTERNALS__')) {
      void emit(APPEARANCE_SYNC_EVENT, currentState).catch(() => {});
    }
  }
  notifyListeners();
}

/** 切换设计风格：若当前为某风格的默认配色则联动切换，否则保留用户已选配色。 */
export function selectDesignStyle(style: DesignStyleId): void {
  const nextRecipeId = isStyleDefaultRecipeId(currentState.recipeId)
    ? getStyleDefaultRecipe(style).id
    : currentState.recipeId;
  updateAppearanceState({ style, recipeId: nextRecipeId });
}

/** 切换全局字体种类并同步至主窗、桌崽与逢魔小窗。 */
export function selectFontStyle(mode: FontStyleMode): void {
  updateAppearanceState({ fontStyle: mode });
}

/** 切换全局正文字号（精确像素 12–20px），同步更新兼容档位并广播。 */
export function selectFontSizePx(px: number): void {
  const fontSizePx = clampFontSizePx(px);
  updateAppearanceState({ fontSizePx, fontScale: sizePxToFontScale(fontSizePx) });
}

/** 切换全局字体大小缩放档位并同步至主窗、桌崽与逢魔小窗。 */
export function selectFontScale(scale: FontScaleMode): void {
  const fontSizePx = fontScaleToSizePx(scale);
  updateAppearanceState({ fontScale: scale, fontSizePx });
}

/** 一键重置回系统安全基准「现代科技风 + 科技钴蓝 + 现代无衬线 + 14px 标准字号」。 */
export function resetAppearanceToSystemDefault(): void {
  updateAppearanceState({
    style: 'glass',
    recipeId: SYSTEM_APPEARANCE_RECIPE.id,
    neutralSurface: 'auto',
    density: 'comfortable',
    radius: 'auto',
    fontStyle: 'modern',
    fontSizePx: FONT_SIZE_PX_DEFAULT,
    fontScale: 'md',
  });
}

/** 从当前 localStorage 重新同步外观快照（兼容多窗口与单测环境重置）。 */
export function syncAppearanceFromStorage(): void {
  const fresh = readAppearanceFromStorage();
  const nextSerialized = JSON.stringify(fresh);
  if (nextSerialized !== serializedCurrentState) {
    currentState = fresh;
    serializedCurrentState = nextSerialized;
    notifyListeners();
  } else {
    applyAppearanceStateToDocument(currentState);
  }
}

function subscribeAppearance(listener: () => void): () => void {
  const wasEmpty = listeners.size === 0;
  listeners.add(listener);
  if (wasEmpty) ensureAppearanceWatchers(syncAppearanceFromStorage, applyPassiveAppearancePatch);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) teardownAppearanceWatchers();
  };
}

/** 读取当前全局外观状态并在三窗口间保持实时同步（共享模块级单例监听器）。 */
export function useAppearanceStore(): AppearanceState {
  return useSyncExternalStore(
    subscribeAppearance,
    () => currentState,
    () => DEFAULT_APPEARANCE_STATE,
  );
}
