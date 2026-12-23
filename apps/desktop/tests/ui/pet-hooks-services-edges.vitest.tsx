// @vitest-environment jsdom
/** @file 覆盖桌宠穿透轮询、形象恢复竞态、拖拽手势与异常反馈边界。 */
import { act, renderHook, waitFor } from '@testing-library/react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePetCharacter } from '../../src/features/desktop-pet/hooks/usePetCharacter';
import { usePetDrag } from '../../src/features/desktop-pet/hooks/usePetDrag';
import type { PetScene } from '../../src/features/desktop-pet/renderer/pet-scene';
import { startPetPassthrough } from '../../src/features/desktop-pet/services/pet-passthrough';

const mocks = vi.hoisted(() => ({
  invoke: vi.fn<(cmd: string, args?: Record<string, unknown>) => Promise<unknown>>(),
  readPetCharacter: vi.fn(),
  writePetCharacter: vi.fn(),
  watchCallback: undefined as ((id: string | null) => void) | undefined,
  watchUnlisten: vi.fn(),
}));
vi.mock('@tauri-apps/api/core', () => ({ invoke: mocks.invoke }));
vi.mock('../../src/features/desktop-pet/services/pet-character-bridge', () => ({
  readPetCharacter: () => mocks.readPetCharacter(),
  writePetCharacter: (next: string | null) => mocks.writePetCharacter(next),
  watchPetCharacter: async (cb: (id: string | null) => void) => {
    mocks.watchCallback = cb;
    return mocks.watchUnlisten;
  },
}));

describe('startPetPassthrough 菜单覆盖、画布命中与原生异常处理', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    document.body.innerHTML = '';
    mocks.invoke.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('覆盖指针在菜单内、画布外、透明/不透明命中及原生报错回调', async () => {
    const canvas = document.createElement('canvas');
    vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue(new DOMRect(10, 10, 100, 100));
    const menu = document.createElement('div');
    menu.className = 'pet-context-menu';
    vi.spyOn(menu, 'getBoundingClientRect').mockReturnValue(new DOMRect(120, 10, 80, 80));
    document.body.append(canvas, menu);

    const failed = vi.fn();
    const scene = {
      hitTest: vi.fn((_x: number, _y: number, cb: (visible: boolean) => void) => cb(false)),
    } as unknown as PetScene;

    expect(startPetPassthrough(canvas, scene, failed)).toBeTypeOf('function');

    vi.stubGlobal('__TAURI_INTERNALS__', {});
    mocks.invoke
      .mockResolvedValueOnce({ x: 130, y: 20, pressed: false })
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce({ x: 500, y: 500, pressed: false })
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce({ x: 30, y: 30, pressed: false })
      .mockRejectedValueOnce(new Error('passthrough boom'))
      .mockRejectedValueOnce(new Error('pointer fail'));

    const stop = startPetPassthrough(canvas, scene, failed);
    await vi.advanceTimersByTimeAsync(1);
    expect(mocks.invoke).toHaveBeenCalledWith('set_pet_passthrough', { ignore: false });

    await vi.advanceTimersByTimeAsync(45);
    expect(mocks.invoke).toHaveBeenCalledWith('set_pet_passthrough', { ignore: true });

    await vi.advanceTimersByTimeAsync(45);
    expect(scene.hitTest).toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(45);
    expect(failed).toHaveBeenCalledWith(expect.stringContaining('桌宠点击穿透不可用'));
    stop();
  });
});

describe('usePetCharacter 异常恢复、跨窗覆盖保护与切换失败', () => {
  beforeEach(() => {
    mocks.readPetCharacter.mockReset();
    mocks.writePetCharacter.mockReset();
    mocks.watchCallback = undefined;
    mocks.watchUnlisten.mockReset();
  });

  it('恢复失败时清空激活形象并提示错误，支持清空选择与切换失败提示', async () => {
    mocks.readPetCharacter.mockRejectedValueOnce(new Error('read denied'));
    const { result } = renderHook(() => usePetCharacter());
    await waitFor(() => expect(result.current.ready).toBe(true));
    expect(result.current.id).toBeNull();
    expect(result.current.error).toContain('形象恢复失败');

    mocks.writePetCharacter.mockRejectedValueOnce(new Error('write denied'));
    await act(async () => {
      await result.current.select('shiranui');
    });
    expect(result.current.error).toContain('形象切换失败');

    mocks.writePetCharacter.mockResolvedValueOnce('ootengu');
    await act(async () => {
      await result.current.select('ootengu');
    });
    expect(result.current.id).toBe('ootengu');

    act(() => mocks.watchCallback?.(null));
    expect(result.current.hasCharacter).toBe(false);
  });
});

describe('usePetDrag 轻点过滤、网页预览拖拽与桌面拖动失败', () => {
  beforeEach(() => {
    mocks.invoke.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('区分轻点与超过阈值拖拽，覆盖网页偏移与桌面拖拽错误回推', async () => {
    const reportError = vi.fn();
    const { result } = renderHook(() => usePetDrag(reportError));
    const target = { setPointerCapture: vi.fn(), releasePointerCapture: vi.fn() };
    const ev = (button: number, screenX: number, screenY: number) =>
      ({
        button,
        screenX,
        screenY,
        pointerId: 1,
        currentTarget: target,
      }) as unknown as ReactPointerEvent<HTMLButtonElement>;

    act(() => {
      result.current.handlers.onPointerDown(ev(2, 0, 0));
      result.current.handlers.onPointerDown(ev(0, 100, 100));
      result.current.handlers.onPointerMove(ev(0, 102, 102));
    });
    expect(result.current.allowClick()).toBe(true);

    act(() => {
      result.current.handlers.onPointerMove(ev(0, 120, 130));
    });
    expect(result.current.dragging).toBe(true);
    expect(result.current.offset).toEqual({ x: 20, y: 30 });
    expect(result.current.allowClick()).toBe(false);
    act(() => result.current.handlers.onPointerUp());
    expect(result.current.dragging).toBe(false);

    vi.stubGlobal('__TAURI_INTERNALS__', {});
    mocks.invoke.mockRejectedValueOnce(new Error('drag denied'));
    act(() => {
      result.current.handlers.onPointerDown(ev(0, 10, 10));
      result.current.handlers.onPointerMove(ev(0, 40, 40));
    });
    await waitFor(() => expect(reportError).toHaveBeenCalledWith('拖拽失败：Error: drag denied'));
  });
});
