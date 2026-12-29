/** @file 验证外观快照中字体种类与像素字号（12–20px）的旧快照无损迁移、持久化、DOM 挂载与跨窗同步。 */
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const tauriEvent = vi.hoisted(() => {
  let handler: ((event: { payload: unknown }) => void) | null = null;
  return {
    emit: vi.fn(async () => undefined),
    listen: vi.fn(async (_name: string, cb: (event: { payload: unknown }) => void) => {
      handler = cb;
      return () => {
        handler = null;
      };
    }),
    trigger(payload: unknown) {
      handler?.({ payload });
    },
    reset() {
      handler = null;
      this.emit.mockReset().mockResolvedValue(undefined);
      this.listen.mockClear();
    },
  };
});

vi.mock('@tauri-apps/api/event', () => ({
  emit: tauriEvent.emit,
  listen: tauriEvent.listen,
}));

import {
  APPEARANCE_STORAGE_KEY,
  readAppearanceFromStorage,
} from '../../src/shared/stores/appearance-storage';
import {
  getAppearanceSnapshot,
  resetAppearanceToSystemDefault,
  selectFontScale,
  selectFontSizePx,
  selectFontStyle,
  syncAppearanceFromStorage,
  useAppearanceStore,
} from '../../src/shared/stores/appearance-store';

describe('appearance-storage 与 appearance-store 像素字号迁移、持久化及跨窗同步', () => {
  beforeEach(() => {
    tauriEvent.reset();
    Reflect.deleteProperty(window, '__TAURI_INTERNALS__');
    localStorage.clear();
    syncAppearanceFromStorage();
    resetAppearanceToSystemDefault();
  });

  afterEach(() => {
    Reflect.deleteProperty(window, '__TAURI_INTERNALS__');
  });

  it('老版本快照缺少字体字段时保留原有偏好并安全回退至 modern / 14px / md', () => {
    localStorage.setItem(
      APPEARANCE_STORAGE_KEY,
      JSON.stringify({
        style: 'journal',
        recipeId: 'fox',
        neutralSurface: 'washi',
        density: 'compact',
        radius: 'soft',
        favoriteIds: ['fox'],
      }),
    );
    const parsed = readAppearanceFromStorage();
    expect(parsed.style).toBe('journal');
    expect(parsed.recipeId).toBe('fox');
    expect(parsed.neutralSurface).toBe('washi');
    expect(parsed.density).toBe('compact');
    expect(parsed.radius).toBe('soft');
    expect(parsed.favoriteIds).toEqual(['fox']);
    expect(parsed.fontStyle).toBe('modern');
    expect(parsed.fontSizePx).toBe(14);
    expect(parsed.fontScale).toBe('md');
  });

  it('仅含旧版 fontScale 的快照自动无损迁移为对应像素字号，超界或非法像素值安全夹取/回退', () => {
    for (const [legacyScale, expectedPx] of [
      ['sm', 13],
      ['md', 14],
      ['lg', 15],
      ['xl', 16],
    ] as const) {
      localStorage.setItem(
        APPEARANCE_STORAGE_KEY,
        JSON.stringify({ style: 'glass', fontScale: legacyScale }),
      );
      const migrated = readAppearanceFromStorage();
      expect(migrated.fontSizePx).toBe(expectedPx);
      expect(migrated.fontScale).toBe(legacyScale);
    }

    localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify({ fontSizePx: 8 }));
    expect(readAppearanceFromStorage().fontSizePx).toBe(12);

    localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify({ fontSizePx: 28 }));
    expect(readAppearanceFromStorage().fontSizePx).toBe(20);

    localStorage.setItem(
      APPEARANCE_STORAGE_KEY,
      JSON.stringify({ style: 'obsidian', fontStyle: 'invalid-font', fontScale: 'huge' }),
    );
    const fallback = readAppearanceFromStorage();
    expect(fallback.style).toBe('obsidian');
    expect(fallback.fontStyle).toBe('modern');
    expect(fallback.fontSizePx).toBe(14);
    expect(fallback.fontScale).toBe('md');
  });

  it('selectFontSizePx / selectFontStyle 持久化并写入 --z-font-size-px、data-font-size 与跨窗广播', () => {
    Object.defineProperty(window, '__TAURI_INTERNALS__', { value: {}, configurable: true });
    const { result, unmount } = renderHook(() => useAppearanceStore());

    act(() => {
      selectFontStyle('serif');
      selectFontSizePx(18);
    });
    expect(result.current.fontStyle).toBe('serif');
    expect(result.current.fontSizePx).toBe(18);
    expect(result.current.fontScale).toBe('xl');
    expect(document.documentElement.dataset.fontStyle).toBe('serif');
    expect(document.documentElement.dataset.fontSize).toBe('18');
    expect(document.documentElement.dataset.fontScale).toBe('xl');
    expect(document.documentElement.style.getPropertyValue('--z-font-size-px')).toBe('18px');
    expect(document.documentElement.style.getPropertyValue('--z-font-scale')).toBe('1.2857');
    expect(readAppearanceFromStorage().fontSizePx).toBe(18);
    expect(tauriEvent.emit).toHaveBeenCalledWith(
      'zaiji:appearance-sync',
      expect.objectContaining({ fontStyle: 'serif', fontSizePx: 18, fontScale: 'xl' }),
    );

    // 兼容旧 selectFontScale 调用，同步联动 fontSizePx
    act(() => {
      selectFontScale('lg');
    });
    expect(result.current.fontSizePx).toBe(15);
    expect(document.documentElement.dataset.fontSize).toBe('15');
    expect(document.documentElement.style.getPropertyValue('--z-font-size-px')).toBe('15px');

    // 模拟另一窗口收到 Tauri 外观同步广播（含精确像素与旧版 fontScale 两种负载）
    act(() => {
      tauriEvent.trigger({ fontStyle: 'onmyoji', fontSizePx: 12 });
    });
    expect(getAppearanceSnapshot().fontStyle).toBe('onmyoji');
    expect(getAppearanceSnapshot().fontSizePx).toBe(12);
    expect(document.documentElement.dataset.fontSize).toBe('12');
    expect(document.documentElement.style.getPropertyValue('--z-font-size-px')).toBe('12px');

    act(() => {
      tauriEvent.trigger({ fontScale: 'sm' });
    });
    expect(getAppearanceSnapshot().fontSizePx).toBe(13);
    expect(document.documentElement.dataset.fontSize).toBe('13');

    // 覆盖第 5 档极客等宽写入、冷启动存储往返、跨窗正向同步与非法值拦截
    act(() => selectFontStyle('mono'));
    expect(result.current.fontStyle).toBe('mono');
    expect(document.documentElement.dataset.fontStyle).toBe('mono');
    expect(readAppearanceFromStorage().fontStyle).toBe('mono');
    act(() => syncAppearanceFromStorage());
    expect(getAppearanceSnapshot().fontStyle).toBe('mono');
    act(() => tauriEvent.trigger({ fontStyle: 'invalid-font-mode' }));
    expect(getAppearanceSnapshot().fontStyle).toBe('mono');
    act(() => tauriEvent.trigger({ fontStyle: 'serif' }));
    expect(getAppearanceSnapshot().fontStyle).toBe('serif');
    act(() => tauriEvent.trigger({ fontStyle: 'mono' }));
    expect(getAppearanceSnapshot().fontStyle).toBe('mono');

    // 模拟跨窗口 storage 事件同步
    localStorage.setItem(
      APPEARANCE_STORAGE_KEY,
      JSON.stringify({ ...getAppearanceSnapshot(), fontStyle: 'rounded', fontSizePx: 19 }),
    );
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: APPEARANCE_STORAGE_KEY }));
    });
    expect(result.current.fontStyle).toBe('rounded');
    expect(result.current.fontSizePx).toBe(19);
    expect(document.documentElement.dataset.fontSize).toBe('19');
    expect(document.documentElement.style.getPropertyValue('--z-font-size-px')).toBe('19px');

    act(() => {
      resetAppearanceToSystemDefault();
    });
    expect(result.current.fontStyle).toBe('modern');
    expect(result.current.fontSizePx).toBe(14);
    expect(result.current.fontScale).toBe('md');
    expect(document.documentElement.dataset.fontStyle).toBe('modern');
    expect(document.documentElement.dataset.fontSize).toBe('14');
    expect(document.documentElement.style.getPropertyValue('--z-font-size-px')).toBe('14px');
    unmount();
  });
});
