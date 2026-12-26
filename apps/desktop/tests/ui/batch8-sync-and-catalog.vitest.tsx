/** @file 批次 8 回归单测（一）：跨窗外观单例与异步退订守卫、桌崽气泡观察器释放、镜像前缀安全校验与桌崽远程清单清洗。 */
import { act, renderHook } from '@testing-library/react';
import { Group, Object3D, OrthographicCamera } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const eventMocks = vi.hoisted(() => ({
  listen: vi.fn<(...args: unknown[]) => Promise<() => void>>(),
  emit: vi.fn<(...args: unknown[]) => Promise<void>>(async () => undefined),
}));

vi.mock('@tauri-apps/api/event', () => ({
  listen: (...args: unknown[]) => eventMocks.listen(...args),
  emit: (...args: unknown[]) => eventMocks.emit(...args),
}));

import { parseAppUpdateConfig } from '../../src/features/app-updater/model/update-types';
import { parsePetDownloadSource } from '../../src/features/desktop-pet/model/pet-download-source';
import {
  parseRemotePetCatalog,
  sanitizeLocalPetBitmapPath,
} from '../../src/features/desktop-pet/model/pet-remote-catalog-parser';
import {
  createPetSpeechAnchor,
  fitPetCamera,
} from '../../src/features/desktop-pet/renderer/pet-layout';
import { parseClientSettings } from '../../src/shared/preferences/client-settings-schema';
import { validateHttpsMirrorPrefix } from '../../src/shared/preferences/https-mirror-url';
import {
  APPEARANCE_STORAGE_KEY,
  getAppearanceSnapshot,
  resetAppearanceToSystemDefault,
  syncAppearanceFromStorage,
  useAppearanceStore,
} from '../../src/shared/stores/appearance-store';

describe('批次 8 H-09 / H-10 / M-03 / M-04 回归验证', () => {
  beforeEach(() => {
    localStorage.clear();
    eventMocks.listen.mockReset();
    eventMocks.emit.mockReset();
    syncAppearanceFromStorage();
    resetAppearanceToSystemDefault();
    Object.defineProperty(window, '__TAURI_INTERNALS__', { value: {}, configurable: true });
  });

  afterEach(() => {
    document.body.replaceChildren();
    Reflect.deleteProperty(window, '__TAURI_INTERNALS__');
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('H-09: 多组件并发订阅仅注册唯一一组监听器，提前退订即时调用迟到的 unlisten 且被动事件不回写 localStorage', async () => {
    let resolveListen: ((fn: () => void) => void) | undefined;
    let capturedHandler: ((event: { payload: unknown }) => void) | undefined;
    const lateUnlisten = vi.fn();
    eventMocks.listen.mockImplementationOnce((...args: unknown[]) => {
      capturedHandler = args[1] as (event: { payload: unknown }) => void;
      return new Promise<() => void>((resolve) => {
        resolveListen = resolve;
      });
    });

    const h1 = renderHook(() => useAppearanceStore());
    const h2 = renderHook(() => useAppearanceStore());
    const h3 = renderHook(() => useAppearanceStore());
    expect(eventMocks.listen).toHaveBeenCalledTimes(1);
    h1.unmount();
    h2.unmount();
    h3.unmount();
    resolveListen?.(lateUnlisten);
    await Promise.resolve();
    expect(lateUnlisten).toHaveBeenCalledTimes(1);

    const activeUnlisten = vi.fn();
    eventMocks.listen.mockImplementationOnce((...args: unknown[]) => {
      capturedHandler = args[1] as (event: { payload: unknown }) => void;
      return Promise.resolve(activeUnlisten);
    });
    const setItemSpy = vi.spyOn(Storage.prototype, 'setItem');
    const h4 = renderHook(() => useAppearanceStore());
    await Promise.resolve();
    setItemSpy.mockClear();

    act(() => {
      capturedHandler?.({
        payload: { style: 'obsidian', fontSizePx: 999, bannerMode: 'malicious', recipeId: 'fox' },
      });
    });
    expect(getAppearanceSnapshot().style).toBe('obsidian');
    expect(getAppearanceSnapshot().fontSizePx).toBe(20);
    expect(getAppearanceSnapshot().bannerMode).toBe('auto');
    expect(setItemSpy).not.toHaveBeenCalledWith(APPEARANCE_STORAGE_KEY, expect.anything());
    h4.unmount();
    expect(activeUnlisten).toHaveBeenCalledTimes(1);
  });

  it('H-10: createPetSpeechAnchor 在 dispose 时断开 ResizeObserver', () => {
    const disconnectSpy = vi.fn();
    class MockResizeObserver {
      observe = vi.fn();
      disconnect = disconnectSpy;
    }
    vi.stubGlobal('ResizeObserver', MockResizeObserver);
    const root = document.createElement('aside');
    root.className = 'desktop-pet';
    const canvas = document.createElement('canvas');
    root.append(canvas);
    document.body.append(root);
    const model = new Group();
    const head = new Object3D();
    head.name = 'bip01_head';
    model.add(head);
    const camera = new OrthographicCamera();
    fitPetCamera(camera, 364, 323);
    const anchor = createPetSpeechAnchor(canvas, model, camera);
    anchor.dispose();
    expect(disconnectSpy).toHaveBeenCalledTimes(1);
  });

  it('M-03 & M-04: 远程桌崽清单与统一镜像前缀拦截越界/私网/凭据并支持存量自愈', () => {
    expect(sanitizeLocalPetBitmapPath('/assets/pets/ootengu.png')).toBe('/assets/pets/ootengu.png');
    expect(sanitizeLocalPetBitmapPath('//evil.example.com/a.png')).toBeUndefined();
    expect(sanitizeLocalPetBitmapPath('data:image/svg+xml,<svg/>')).toBeUndefined();
    expect(sanitizeLocalPetBitmapPath('/assets/../secret.png')).toBeUndefined();

    const catalog = parseRemotePetCatalog({
      version: 1,
      models: [
        {
          id: 'ootengu',
          hero: '大天狗',
          skin: '高天',
          assetFile: 'ootengu.zip',
          modelFile: 'sub/ootengu.glb',
          portrait: '//evil.com/steal.png',
          scale: 1.2,
          sizeBytes: 2048,
        },
        { id: 'bad-zip', hero: 'x', skin: 'y', assetFile: '..' },
        { id: 'bad-glb', hero: 'x', skin: 'y', assetFile: 'a.zip', modelFile: '../x.glb' },
        { id: 'bad-scale', hero: 'x', skin: 'y', assetFile: 'b.zip', scale: 0 },
        {
          id: 'bad-oversize',
          hero: 'x',
          skin: 'y',
          assetFile: 'c.zip',
          sizeBytes: 3 * 1024 * 1024 * 1024,
        },
      ],
    });
    expect(catalog.models.map((m) => m.id)).toEqual(['ootengu']);
    expect(catalog.models[0]?.portrait).toBeUndefined();

    expect(validateHttpsMirrorPrefix('')).toBeNull();
    expect(validateHttpsMirrorPrefix('https://ghproxy.net/gh/')).toBeNull();
    for (const bad of [
      'http://ghproxy.net/',
      'https://user:secret@ghproxy.net/',
      'https://ghproxy.net/?url=',
      'https://ghproxy.net/#frag',
      'https://localhost/',
      'https://127.0.0.1/',
      'https://10.0.0.1/',
      'https://172.16.5.1/',
      'https://192.168.1.1/',
      'https://169.254.169.254/',
      'https://100.64.0.1/',
      'https://[::1]/',
      'https://[fe80::1]/',
      'https://[::ffff:127.0.0.1]/',
      'https://intranet/',
    ]) {
      expect(validateHttpsMirrorPrefix(bad)).toBeTruthy();
    }
    expect(
      parseAppUpdateConfig('{"autoCheckOnStartup":false,"mirrorPrefix":"https://127.0.0.1/"}'),
    ).toEqual({ autoCheckOnStartup: false, mirrorPrefix: '' });
    expect(
      parsePetDownloadSource(
        '{"repo":"YiStick/zaiji","releaseTag":"v1","mirrorPrefix":"https://ghproxy.net/?x=1"}',
      ),
    ).toEqual({ repo: 'YiStick/zaiji', releaseTag: 'v1', mirrorPrefix: '' });
    const healed = parseClientSettings({
      version: 1,
      values: {
        'zaiji-app-updater-v1':
          '{"version":1,"autoCheckOnStartup":false,"mirrorPrefix":"https://localhost/"}',
      },
    });
    expect(JSON.parse(healed.values['zaiji-app-updater-v1']!).mirrorPrefix).toBe('');
  });
});
