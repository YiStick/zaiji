/** @file 验证主窗口缩放防卡顿钩子、顶栏高度去重测量、最小尺寸配置与原生标题栏暗亮色同步。 */
import { readFileSync } from 'node:fs';
import { useRef } from 'react';
import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const invokeMock = vi.fn<(...args: unknown[]) => Promise<void>>(() => Promise.resolve());

vi.mock('@tauri-apps/api/core', () => ({
  invoke: (...args: unknown[]) => invokeMock(...args),
}));

import { useTopbarHeight } from '../../src/shared/hooks/useTopbarHeight';
import {
  WINDOW_RESIZE_SETTLE_MS,
  useWindowResizingAttribute,
} from '../../src/shared/hooks/useWindowResizingAttribute';
import {
  resetNativeMainWindowAppearanceCacheForTest,
  syncNativeMainWindowAppearance,
} from '../../src/shared/services/window-appearance-bridge';

function ResizeProbe() {
  useWindowResizingAttribute();
  return null;
}

function TopbarProbe() {
  const ref = useRef<HTMLElement>(null);
  useTopbarHeight(ref);
  return <header ref={ref} />;
}

describe('主窗口缩放性能优化与最小尺寸配置', () => {
  beforeEach(() => {
    invokeMock.mockReset();
    invokeMock.mockResolvedValue(undefined);
    resetNativeMainWindowAppearanceCacheForTest();
    delete document.documentElement.dataset.resizing;
    document.documentElement.removeAttribute('data-window');
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    Reflect.deleteProperty(window, '__TAURI_INTERNALS__');
    delete document.documentElement.dataset.resizing;
    document.documentElement.removeAttribute('data-window');
  });

  it('useWindowResizingAttribute 仅在真实宽高变化时标记 data-resizing，静止与卸载后清理', () => {
    vi.useFakeTimers();
    Object.defineProperty(window, 'innerWidth', { value: 1280, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: 720, configurable: true });

    const view = render(<ResizeProbe />);
    act(() => {
      window.dispatchEvent(new Event('resize'));
    });
    expect(document.documentElement.dataset.resizing).toBeUndefined();

    Object.defineProperty(window, 'innerWidth', { value: 1120, configurable: true });
    act(() => {
      window.dispatchEvent(new Event('resize'));
    });
    expect(document.documentElement.dataset.resizing).toBe('true');

    act(() => {
      vi.advanceTimersByTime(WINDOW_RESIZE_SETTLE_MS - 30);
    });
    expect(document.documentElement.dataset.resizing).toBe('true');

    Object.defineProperty(window, 'innerWidth', { value: 1040, configurable: true });
    act(() => {
      window.dispatchEvent(new Event('resize'));
      vi.advanceTimersByTime(WINDOW_RESIZE_SETTLE_MS - 30);
    });
    expect(document.documentElement.dataset.resizing).toBe('true');

    act(() => {
      vi.advanceTimersByTime(30);
    });
    expect(document.documentElement.dataset.resizing).toBeUndefined();

    Object.defineProperty(window, 'innerHeight', { value: 660, configurable: true });
    act(() => {
      window.dispatchEvent(new Event('resize'));
    });
    expect(document.documentElement.dataset.resizing).toBe('true');

    view.unmount();
    expect(document.documentElement.dataset.resizing).toBeUndefined();
  });

  it('useTopbarHeight 优先使用 borderBoxSize 且相同高度不重复写回样式', () => {
    let trigger: (entries: ResizeObserverEntry[]) => void = () => {};
    class StubObserver implements ResizeObserver {
      constructor(cb: ResizeObserverCallback) {
        trigger = (entries) => cb(entries, this);
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    vi.stubGlobal('ResizeObserver', StubObserver);

    const rectSpy = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockReturnValue(new DOMRect(0, 0, 1000, 56));
    const shell = document.createElement('div');
    shell.className = 'app-shell';
    document.body.append(shell);
    const setPropSpy = vi.spyOn(shell.style, 'setProperty');

    const view = render(<TopbarProbe />, { container: shell });
    expect(setPropSpy).toHaveBeenCalledTimes(1);
    expect(shell.style.getPropertyValue('--topbar-height')).toBe('56px');
    rectSpy.mockClear();
    setPropSpy.mockClear();

    const sameEntry = {
      borderBoxSize: [{ blockSize: 56, inlineSize: 980 }],
    } as unknown as ResizeObserverEntry;
    trigger([sameEntry]);
    expect(rectSpy).not.toHaveBeenCalled();
    expect(setPropSpy).not.toHaveBeenCalled();

    const wrappedEntry = {
      borderBoxSize: [{ blockSize: 88.2, inlineSize: 780 }],
    } as unknown as ResizeObserverEntry;
    trigger([wrappedEntry]);
    expect(rectSpy).not.toHaveBeenCalled();
    expect(setPropSpy).toHaveBeenCalledTimes(1);
    expect(shell.style.getPropertyValue('--topbar-height')).toBe('89px');

    view.unmount();
    shell.remove();
  });

  it('syncNativeMainWindowAppearance 仅在 Tauri 主窗口按值去重同步，跳过桌宠子窗与非法色值', async () => {
    syncNativeMainWindowAppearance(true, '#141923');
    expect(invokeMock).not.toHaveBeenCalled();

    Object.defineProperty(window, '__TAURI_INTERNALS__', {
      value: {},
      configurable: true,
    });
    document.documentElement.setAttribute('data-window', 'pet');
    syncNativeMainWindowAppearance(true, '#141923');
    expect(invokeMock).not.toHaveBeenCalled();

    document.documentElement.removeAttribute('data-window');
    syncNativeMainWindowAppearance(true, 'not-a-color');
    expect(invokeMock).not.toHaveBeenCalled();

    syncNativeMainWindowAppearance(true, '#141923');
    syncNativeMainWindowAppearance(true, '#141923');
    expect(invokeMock).toHaveBeenCalledTimes(1);
    expect(invokeMock).toHaveBeenCalledWith('sync_main_window_appearance', {
      dark: true,
      backgroundHex: '#141923',
    });

    invokeMock.mockRejectedValueOnce(new Error('ipc busy'));
    syncNativeMainWindowAppearance(false, '#F3F5F9');
    await Promise.resolve();
    await Promise.resolve();
    syncNativeMainWindowAppearance(false, '#f3f5f9');
    expect(invokeMock).toHaveBeenCalledTimes(3);
  });

  it('tauri.conf.json 显式配置 960x620 主窗口最小尺寸与初始背景色', () => {
    const raw = JSON.parse(readFileSync('src-tauri/tauri.conf.json', 'utf8')) as {
      app: {
        windows: Array<{
          width?: number;
          height?: number;
          minWidth?: number;
          minHeight?: number;
          backgroundColor?: string;
        }>;
      };
    };
    const mainWin = raw.app.windows[0];
    expect(mainWin?.minWidth).toBe(960);
    expect(mainWin?.minHeight).toBe(620);
    expect(mainWin?.width).toBeGreaterThanOrEqual(960);
    expect(mainWin?.height).toBeGreaterThanOrEqual(620);
    expect(mainWin?.backgroundColor).toMatch(/^#[0-9a-f]{6}$/i);
  });
});
