/** @file 外观全局状态跨窗口与本地存储单例监听器（引用计数 + 异步世代号防悬挂泄漏）。 */
import { listen } from '@tauri-apps/api/event';
import {
  APPEARANCE_STORAGE_KEY,
  LEGACY_THEME_STORAGE_KEY,
  sanitizeAppearancePatch,
  type AppearanceState,
} from './appearance-storage';

export const APPEARANCE_SYNC_EVENT = 'zaiji:appearance-sync';

let watchGeneration = 0;
let stopGlobalWatchers: (() => void) | undefined;

/**
 * 启动窗口级唯一一组 `storage` / `focus` / `visibilitychange` 与 Tauri `listen` 监听器；
 * 若在 `listen()` 异步返回前已退订，通过单调 `watchGeneration` 立即调用 `unlisten()` 杜绝泄漏。
 */
export function ensureAppearanceWatchers(
  onSyncFromStorage: () => void,
  onPassivePatch: (patch: Partial<AppearanceState>) => void,
): void {
  if (stopGlobalWatchers || typeof window === 'undefined') return;
  const generation = ++watchGeneration;
  onSyncFromStorage();

  const onStorage = (event: StorageEvent): void => {
    if (
      event.key === APPEARANCE_STORAGE_KEY ||
      event.key === LEGACY_THEME_STORAGE_KEY ||
      event.key === null
    ) {
      onSyncFromStorage();
    }
  };
  const onVisibility = (): void => {
    if (document.visibilityState === 'visible') onSyncFromStorage();
  };
  window.addEventListener('storage', onStorage);
  window.addEventListener('focus', onSyncFromStorage);
  document.addEventListener('visibilitychange', onVisibility);

  let unlistenTauri: (() => void) | undefined;
  if (Object.hasOwn(window, '__TAURI_INTERNALS__')) {
    void listen<unknown>(APPEARANCE_SYNC_EVENT, (event) => {
      if (generation !== watchGeneration) return;
      const cleanPatch = sanitizeAppearancePatch(event.payload);
      if (cleanPatch) {
        onPassivePatch(cleanPatch);
      } else {
        onSyncFromStorage();
      }
    })
      .then((unlisten) => {
        if (generation !== watchGeneration) {
          unlisten();
        } else {
          unlistenTauri = unlisten;
        }
      })
      .catch(() => {});
  }

  stopGlobalWatchers = () => {
    watchGeneration += 1;
    window.removeEventListener('storage', onStorage);
    window.removeEventListener('focus', onSyncFromStorage);
    document.removeEventListener('visibilitychange', onVisibility);
    unlistenTauri?.();
    unlistenTauri = undefined;
  };
}

/** 当最后一个外观订阅组件卸载时，统一拆除全局监听器。 */
export function teardownAppearanceWatchers(): void {
  if (!stopGlobalWatchers) return;
  const stop = stopGlobalWatchers;
  stopGlobalWatchers = undefined;
  stop();
}
