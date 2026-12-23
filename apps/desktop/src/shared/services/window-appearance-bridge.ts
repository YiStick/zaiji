/** @file 将主窗口当前暗亮色模式与画布背景色同步至 Windows 原生标题栏及 WebView2 底色。 */
import { invoke } from '@tauri-apps/api/core';

/** 校验合法六位十六进制 RGB 色值（#RRGGBB）。 */
const HEX_RGB_RE = /^#[0-9a-f]{6}$/i;

/** 缓存最近一次已同步的主窗口外观指纹，避免 StrictMode 或焦点刷新触发重复 IPC。 */
let lastSyncedKey: string | null = null;

/**
 * 同步主窗口原生标题栏明暗主题与窗口背景色；仅在 Tauri 桌面主窗口内生效。
 * @param dark 当前是否为暗色主题（极简暗色风）。
 * @param backgroundHex 当前主题编译出的 `--z-bg-canvas` 六位十六进制色值。
 * @returns 无返回值。
 */
export function syncNativeMainWindowAppearance(
  dark: boolean,
  backgroundHex: string | undefined,
): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (!Object.hasOwn(window, '__TAURI_INTERNALS__')) return;
  if (document.documentElement.hasAttribute('data-window')) return;
  const trimmed = backgroundHex?.trim() ?? '';
  if (!HEX_RGB_RE.test(trimmed)) return;
  const normalized = trimmed.toLowerCase();
  const key = `${dark ? 'dark' : 'light'}:${normalized}`;
  if (key === lastSyncedKey) return;
  lastSyncedKey = key;
  void invoke('sync_main_window_appearance', { dark, backgroundHex: normalized }).catch(() => {
    if (lastSyncedKey === key) lastSyncedKey = null;
  });
}

/** 仅供单元测试重置模块去重缓存。 */
export function resetNativeMainWindowAppearanceCacheForTest(): void {
  lastSyncedKey = null;
}
