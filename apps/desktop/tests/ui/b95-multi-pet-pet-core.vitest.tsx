/** @file 补齐 pet-passthrough、usePetPositionConfig、useDesktopPet、pet-character-bridge 与 usePetDownloadSource 分支。 */
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const petMocks = vi.hoisted(() => ({
  invoke: vi.fn<(cmd: string, args?: Record<string, unknown>) => Promise<unknown>>(),
  listen: vi.fn(),
  fetchCatalog: vi.fn(),
  saveSource: vi.fn(),
}));

vi.mock('@tauri-apps/api/core', () => ({ invoke: petMocks.invoke }));
vi.mock('@tauri-apps/api/event', () => ({
  listen: (...args: unknown[]) => petMocks.listen(...args),
}));
vi.mock('../../src/features/desktop-pet/services/pet-catalog-service', async (orig) => ({
  ...(await orig<typeof import('../../src/features/desktop-pet/services/pet-catalog-service')>()),
  fetchRemotePetCatalog: (...args: unknown[]) => petMocks.fetchCatalog(...args),
  savePetDownloadSource: (...args: unknown[]) => petMocks.saveSource(...args),
}));

import { useDesktopPet } from '../../src/features/desktop-pet/hooks/useDesktopPet';
import { usePetDownloadSource } from '../../src/features/desktop-pet/hooks/usePetDownloadSource';
import { usePetPositionConfig } from '../../src/features/desktop-pet/hooks/usePetPositionConfig';
import {
  watchPetCharacter,
  writePetCharacter,
} from '../../src/features/desktop-pet/services/pet-character-bridge';
import { startPetPassthrough } from '../../src/features/desktop-pet/services/pet-passthrough';

beforeEach(() => {
  localStorage.clear();
  petMocks.invoke.mockReset();
  petMocks.listen.mockReset().mockResolvedValue(() => {});
  petMocks.fetchCatalog.mockReset();
  petMocks.saveSource.mockReset();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('b95 pet-passthrough 隐藏暂停、窗外退避与 ResizeObserver 分支', () => {
  it('覆盖 ResizeObserver 触发、outsideStreak>=2 退避 120ms、visibilitychange 暂停恢复与卸载后报错静默', async () => {
    vi.useFakeTimers();
    let hidden = false;
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
    let resizeCb: (() => void) | undefined;
    class FakeResizeObserver {
      constructor(cb: () => void) {
        resizeCb = cb;
      }
      observe() {}
      disconnect() {}
    }
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    vi.stubGlobal('__TAURI_INTERNALS__', {});

    const canvas = document.createElement('canvas');
    vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      right: 100,
      bottom: 100,
      width: 100,
      height: 100,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
    const controller = { visible: () => false } as unknown as Parameters<
      typeof startPetPassthrough
    >[1];
    petMocks.invoke.mockImplementation(async (cmd) => {
      if (cmd === 'get_pet_pointer') return { x: 500, y: 500 };
      return undefined;
    });
    const failed = vi.fn();
    const stop = startPetPassthrough(canvas, controller, failed);

    await act(async () => vi.advanceTimersByTimeAsync(200));
    resizeCb?.();
    hidden = true;
    document.dispatchEvent(new Event('visibilitychange'));
    await act(async () => vi.advanceTimersByTimeAsync(200));
    hidden = false;
    document.dispatchEvent(new Event('visibilitychange'));
    await act(async () => Promise.resolve());

    // 卸载后在途请求抛错不应触发 failed。
    let rejectLate!: (e: Error) => void;
    petMocks.invoke.mockReturnValueOnce(
      new Promise((_, rej) => {
        rejectLate = rej;
      }),
    );
    await act(async () => vi.advanceTimersByTimeAsync(150));
    stop();
    rejectLate(new Error('late-fail'));
    await act(async () => Promise.resolve());
    expect(failed).not.toHaveBeenCalled();
  });
});

describe('b95 usePetPositionConfig、useDesktopPet、pet-character-bridge 与 usePetDownloadSource 分支', () => {
  it('覆盖异步未完成前卸载、listen 抛错、字符非法抛错与空字符清键', async () => {
    vi.stubGlobal('__TAURI_INTERNALS__', {});
    let resRead!: (v: unknown) => void;
    let resWatch!: (fn: () => void) => void;
    const lateStop = vi.fn();
    petMocks.invoke.mockReturnValueOnce(new Promise((r) => (resRead = r)));
    petMocks.listen.mockReturnValueOnce(new Promise((r) => (resWatch = r)));
    const hPos = renderHook(() => usePetPositionConfig());
    hPos.unmount();
    await act(async () => {
      resRead({ anchor: 'center', rememberLastPosition: true, lastPosition: null });
      resWatch(lateStop);
      await Promise.resolve();
    });
    expect(lateStop).toHaveBeenCalledTimes(1);

    // 读取失败前卸载 + listen 抛错。
    let rejRead!: (e: Error) => void;
    petMocks.invoke.mockReturnValueOnce(new Promise((_, j) => (rejRead = j)));
    petMocks.listen.mockRejectedValueOnce(new Error('watch-err'));
    const hPos2 = renderHook(() => usePetPositionConfig());
    hPos2.unmount();
    await act(async () => {
      rejRead(new Error('read-err'));
      await Promise.resolve();
    });

    // useDesktopPet 初始化失败与未就绪保护。
    petMocks.invoke.mockRejectedValueOnce(new Error('init-fail'));
    const hPet = renderHook(() => useDesktopPet());
    await act(async () => {
      await hPet.result.current.changeEnabled(true);
      await Promise.resolve();
    });
    expect(hPet.result.current.error).toContain('init-fail');
    hPet.unmount();

    // pet-character-bridge 网页分支。
    vi.unstubAllGlobals();
    await expect(writePetCharacter('INVALID_ID' as never)).rejects.toThrow('无效');
    localStorage.setItem('yys-helper.desktop-pet-character', 'ootengu');
    await writePetCharacter(null);
    expect(localStorage.getItem('yys-helper.desktop-pet-character')).toBeNull();
    const onChar = vi.fn();
    const unwatch = await watchPetCharacter(onChar);
    window.dispatchEvent(new Event('desktop-pet-character'));
    expect(onChar).not.toHaveBeenCalled();
    unwatch();

    // usePetDownloadSource 卸载态分支与空 repo 保存。
    const onErr = vi.fn();
    let resFetch!: (v: unknown) => void;
    let rejFetch!: (e: Error) => void;
    petMocks.fetchCatalog.mockReturnValueOnce(new Promise((r) => (resFetch = r)));
    petMocks.saveSource.mockResolvedValueOnce({ repo: '', releaseTag: 'v1', mirrorPrefix: '' });
    const hSrc = renderHook(() => usePetDownloadSource(onErr));
    await act(async () => {
      expect(
        await hSrc.result.current.saveSourceConfig({
          repo: '',
          releaseTag: 'v1',
          mirrorPrefix: '',
        }),
      ).toBe(true);
    });
    void hSrc.result.current.refreshRemoteCatalog({
      repo: 'a/b',
      releaseTag: 'v1',
      mirrorPrefix: '',
    });
    hSrc.unmount();
    await act(async () => {
      resFetch({ version: 1, models: [] });
      await Promise.resolve();
    });

    petMocks.fetchCatalog.mockReturnValueOnce(new Promise((_, j) => (rejFetch = j)));
    petMocks.saveSource.mockRejectedValueOnce(new Error('save-err'));
    const hSrc2 = renderHook(() => usePetDownloadSource(onErr));
    void hSrc2.result.current.refreshRemoteCatalog({
      repo: 'a/b',
      releaseTag: 'v1',
      mirrorPrefix: '',
    });
    const pSave = hSrc2.result.current.saveSourceConfig({
      repo: 'a/b',
      releaseTag: 'v1',
      mirrorPrefix: '',
    });
    hSrc2.unmount();
    await act(async () => {
      rejFetch(new Error('net-err'));
      expect(await pSave).toBe(false);
    });
  });
});
