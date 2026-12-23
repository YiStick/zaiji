// @vitest-environment jsdom
/** @file 验证 4 档渲染精度桥接层在桌面 IPC 与网页预览模式下的参数校验、旧值无损迁移与事件过滤。 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  normalizePetRenderPrecision,
  type PetRenderPrecision,
} from '../src/features/desktop-pet/model/pet-render-precision';
import {
  DESKTOP_PET_RENDER_PRECISION_EVENT,
  PET_RENDER_PRECISION_STORAGE_KEY,
  readDesktopPetRenderPrecision,
  subscribeDesktopPetRenderPrecision,
  writeDesktopPetRenderPrecision,
} from '../src/features/desktop-pet/services/pet-render-precision-bridge';

const native = vi.hoisted(() => ({
  invoke: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  receive: undefined as ((event: { payload: unknown }) => void) | undefined,
  stop: vi.fn(),
}));
vi.mock('@tauri-apps/api/core', () => ({ invoke: native.invoke }));
vi.mock('@tauri-apps/api/event', () => ({
  listen: async (_name: string, callback: (event: { payload: unknown }) => void) => {
    native.receive = callback;
    return native.stop;
  },
}));

describe('桌崽 4 档渲染精度持久化桥接', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('网页预览模式下非法存储值回退 balanced，兼容旧 low/medium 迁移并忽略非法事件', async () => {
    expect(normalizePetRenderPrecision('extreme')).toBe('balanced');
    expect(normalizePetRenderPrecision('low')).toBe('eco');
    expect(normalizePetRenderPrecision('medium')).toBe('balanced');
    localStorage.setItem(PET_RENDER_PRECISION_STORAGE_KEY, 'invalid-tier');
    expect(await readDesktopPetRenderPrecision()).toBe('balanced');
    localStorage.setItem(PET_RENDER_PRECISION_STORAGE_KEY, 'low');
    expect(await readDesktopPetRenderPrecision()).toBe('eco');

    const webReceived: PetRenderPrecision[] = [];
    const stopWeb = await subscribeDesktopPetRenderPrecision((tier) => webReceived.push(tier));
    expect(await writeDesktopPetRenderPrecision('ultra')).toBe('ultra');
    expect(localStorage.getItem(PET_RENDER_PRECISION_STORAGE_KEY)).toBe('ultra');
    window.dispatchEvent(new CustomEvent(DESKTOP_PET_RENDER_PRECISION_EVENT, { detail: 'broken' }));
    expect(webReceived).toEqual(['ultra']);
    stopWeb();
  });

  it('桌面端通过锁定 IPC 读写并过滤非法跨窗口事件与损坏返回值', async () => {
    vi.stubGlobal('__TAURI_INTERNALS__', {});
    native.invoke
      .mockResolvedValueOnce('corrupted')
      .mockRejectedValueOnce(new Error('ipc error'))
      .mockResolvedValueOnce('eco')
      .mockResolvedValueOnce('invalid-reply');

    expect(await readDesktopPetRenderPrecision()).toBe('balanced');
    expect(await readDesktopPetRenderPrecision()).toBe('balanced');
    expect(await writeDesktopPetRenderPrecision('eco')).toBe('eco');
    expect(native.invoke).toHaveBeenCalledWith('set_desktop_pet_render_precision', {
      precision: 'eco',
    });
    expect(await writeDesktopPetRenderPrecision('high')).toBe('balanced');

    const nativeReceived: PetRenderPrecision[] = [];
    const stopNative = await subscribeDesktopPetRenderPrecision((tier) =>
      nativeReceived.push(tier),
    );
    native.receive?.({ payload: 'high' });
    native.receive?.({ payload: 'low' });
    native.receive?.({ payload: 'bad' });
    expect(nativeReceived).toEqual(['high', 'eco']);
    stopNative();
    expect(native.stop).toHaveBeenCalledOnce();
  });
});
