/** @file 桌崽 4 档渲染精度持久化与跨窗口同步桥接，桌面端走 Tauri IPC，网页预览回退 localStorage。 */
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import {
  DEFAULT_PET_RENDER_PRECISION,
  isPetRenderPrecision,
  normalizePetRenderPrecision,
  type PetRenderPrecision,
} from '../model/pet-render-precision';
import { isPetDesktop } from './pet-bridge';

/** 网页预览与测试模式下使用的本地存储键名。 */
export const PET_RENDER_PRECISION_STORAGE_KEY = 'yys-helper.desktop-pet-render-precision';

/** 桌面端与网页端共用的渲染精度变更事件名（与 Rust 侧锁定契约一致）。 */
export const DESKTOP_PET_RENDER_PRECISION_EVENT = 'desktop-pet-render-precision-changed';

/**
 * 读取已保存的桌崽渲染精度；旧版 low/medium 自动无损迁移，缺失或异常时回退 `balanced`。
 * @returns 已校验的 4 档渲染精度。
 */
export async function readDesktopPetRenderPrecision(): Promise<PetRenderPrecision> {
  if (isPetDesktop()) {
    try {
      const value: unknown = await invoke('get_desktop_pet_render_precision');
      return normalizePetRenderPrecision(value);
    } catch {
      return DEFAULT_PET_RENDER_PRECISION;
    }
  }
  try {
    return normalizePetRenderPrecision(localStorage.getItem(PET_RENDER_PRECISION_STORAGE_KEY));
  } catch {
    return DEFAULT_PET_RENDER_PRECISION;
  }
}

/**
 * 保存并广播桌崽渲染精度档位；非法入参安全收敛为 `balanced`。
 * @param precision 目标渲染精度档位。
 * @returns 实际生效并保存的渲染精度档位。
 */
export async function writeDesktopPetRenderPrecision(
  precision: PetRenderPrecision,
): Promise<PetRenderPrecision> {
  const next = normalizePetRenderPrecision(precision);
  if (isPetDesktop()) {
    const saved: unknown = await invoke('set_desktop_pet_render_precision', { precision: next });
    if (saved === undefined) return next;
    return normalizePetRenderPrecision(saved);
  }
  try {
    localStorage.setItem(PET_RENDER_PRECISION_STORAGE_KEY, next);
  } catch {
    // 浏览器受限存储环境下仍继续触发当前页实时更新。
  }
  window.dispatchEvent(
    new CustomEvent<PetRenderPrecision>(DESKTOP_PET_RENDER_PRECISION_EVENT, { detail: next }),
  );
  return next;
}

/**
 * 订阅跨窗口或同页的桌崽渲染精度变更事件，兼容旧档位迁移并忽略非法载荷。
 * @param listener 接收已校验新档位的回调。
 * @returns 取消订阅函数。
 */
export async function subscribeDesktopPetRenderPrecision(
  listener: (precision: PetRenderPrecision) => void,
): Promise<() => void> {
  function handle(payload: unknown): void {
    if (isPetRenderPrecision(payload) || payload === 'low' || payload === 'medium') {
      listener(normalizePetRenderPrecision(payload));
    }
  }
  if (isPetDesktop()) {
    return listen<unknown>(DESKTOP_PET_RENDER_PRECISION_EVENT, (event) => handle(event.payload));
  }
  function handleCustomEvent(event: Event): void {
    if (event instanceof CustomEvent) handle(event.detail);
  }
  function handleStorageEvent(event: StorageEvent): void {
    if (event.key === PET_RENDER_PRECISION_STORAGE_KEY) handle(event.newValue);
  }
  window.addEventListener(DESKTOP_PET_RENDER_PRECISION_EVENT, handleCustomEvent);
  window.addEventListener('storage', handleStorageEvent);
  return () => {
    window.removeEventListener(DESKTOP_PET_RENDER_PRECISION_EVENT, handleCustomEvent);
    window.removeEventListener('storage', handleStorageEvent);
  };
}
