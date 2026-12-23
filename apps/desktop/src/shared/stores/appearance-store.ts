/** @file 双轴外观全局真源：管理三风格、种子配方、中性表面、密度圆角、字体配置与三窗口实时同步。 */
import { useEffect, useSyncExternalStore } from 'react';
import { emit, listen } from '@tauri-apps/api/event';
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
} from './appearance-storage';

export {
  APPEARANCE_STORAGE_KEY,
  LEGACY_THEME_STORAGE_KEY,
  getAllAvailableRecipes,
  readAppearanceFromStorage,
};
export type { AppearanceState, BannerDisplayMode };

const APPEARANCE_SYNC_EVENT = 'zaiji:appearance-sync';

let currentState: AppearanceState = readAppearanceFromStorage();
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

/** 更新全局外观配置，自动同步 localStorage、旧主题键与跨窗口广播。 */
export function updateAppearanceState(patch: Partial<AppearanceState>, broadcast = true): void {
  currentState = { ...currentState, ...normalizeFontPatch(patch) };
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify(currentState));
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

/**
 * 切换设计风格：若当前为某风格的默认配色，则自动联动切换至目标风格的专属默认配色；
 * 若用户已选式神/自定义配色，则保留该配色并在新风格质感下重编译。
 */
export function selectDesignStyle(style: DesignStyleId): void {
  const nextRecipeId = isStyleDefaultRecipeId(currentState.recipeId)
    ? getStyleDefaultRecipe(style).id
    : currentState.recipeId;
  updateAppearanceState({ style, recipeId: nextRecipeId });
}

/**
 * 切换全局字体种类并同步至主窗、桌崽与逢魔小窗。
 * @param mode 目标字风模式（modern / onmyoji / serif / rounded）。
 * @returns 无返回值。
 */
export function selectFontStyle(mode: FontStyleMode): void {
  updateAppearanceState({ fontStyle: mode });
}

/**
 * 切换全局正文字号（精确像素 12–20px），同步更新兼容档位并广播至主窗、桌崽与逢魔小窗。
 * @param px 目标像素字号（自动夹取至 12–20px 整数）。
 * @returns 无返回值。
 */
export function selectFontSizePx(px: number): void {
  const fontSizePx = clampFontSizePx(px);
  updateAppearanceState({
    fontSizePx,
    fontScale: sizePxToFontScale(fontSizePx),
  });
}

/**
 * 切换全局字体大小缩放档位并同步至主窗、桌崽与逢魔小窗（兼容既有调用方）。
 * @param scale 目标字号档位（sm / md / lg / xl）。
 * @returns 无返回值。
 */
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
  if (JSON.stringify(fresh) !== JSON.stringify(currentState)) {
    currentState = fresh;
    notifyListeners();
  } else {
    applyAppearanceStateToDocument(currentState);
  }
}

function subscribeAppearance(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** 读取当前全局外观状态并在三窗口间保持实时同步。 */
export function useAppearanceStore(): AppearanceState {
  const state = useSyncExternalStore(
    subscribeAppearance,
    () => currentState,
    () => DEFAULT_APPEARANCE_STATE,
  );

  useEffect(() => {
    syncAppearanceFromStorage();
    const onStorage = (event: StorageEvent): void => {
      if (
        event.key === APPEARANCE_STORAGE_KEY ||
        event.key === LEGACY_THEME_STORAGE_KEY ||
        event.key === null
      ) {
        syncAppearanceFromStorage();
      }
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener('focus', syncAppearanceFromStorage);
    const onVisibility = (): void => {
      if (document.visibilityState === 'visible') syncAppearanceFromStorage();
    };
    document.addEventListener('visibilitychange', onVisibility);

    let unlistenTauri: (() => void) | undefined;
    if (Object.hasOwn(window, '__TAURI_INTERNALS__')) {
      void listen<Partial<AppearanceState>>(APPEARANCE_SYNC_EVENT, (event) => {
        if (event.payload && typeof event.payload === 'object' && !Array.isArray(event.payload)) {
          updateAppearanceState(event.payload, false);
        } else {
          syncAppearanceFromStorage();
        }
      })
        .then((fn) => {
          unlistenTauri = fn;
        })
        .catch(() => {});
    }
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('focus', syncAppearanceFromStorage);
      document.removeEventListener('visibilitychange', onVisibility);
      unlistenTauri?.();
    };
  }, []);

  return state;
}
