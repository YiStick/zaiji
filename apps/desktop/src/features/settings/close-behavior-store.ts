/** @file 主窗口关闭行为偏好的读写、跨窗订阅与合法值校验（默认每次询问）。 */
import { useCallback, useSyncExternalStore } from 'react';
import {
  flushClientSettings,
  persistClientSetting,
  readClientSetting,
  removeClientSetting,
  writeClientSetting,
} from '../../shared/preferences/client-settings';

/** 持久化主窗口关闭行为偏好的客户端设置键，前后端白名单保持一致。 */
export const closeBehaviorStorageKey = 'zaiji-close-behavior-v1';

/** 可选的关闭主窗口行为选项清单。 */
export const closeBehaviorOptions = [
  {
    value: 'ask',
    label: '每次询问（默认）',
    description: '点击窗口关闭按钮时弹出提示，由你选择最小化到托盘或完全退出。',
  },
  {
    value: 'minimize',
    label: '最小化到系统托盘',
    description: '点击窗口关闭按钮后直接隐藏到托盘，崽记与已开启的桌宠继续后台运行。',
  },
  {
    value: 'quit',
    label: '完全退出客户端',
    description: '点击窗口关闭按钮后直接关闭客户端与桌宠，不再弹出确认提示。',
  },
] as const;

/** 合法关闭行为枚举类型。 */
export type CloseBehavior = (typeof closeBehaviorOptions)[number]['value'];

/** 订阅变更回调，确保设置页与关闭弹框实时同步。 */
const listeners = new Set<() => void>();

/**
 * 判断外部值是否为合法关闭行为。
 * @param value 未知输入值。
 * @returns 是否属于白名单关闭行为。
 */
export function isCloseBehavior(value: unknown): value is CloseBehavior {
  return value === 'ask' || value === 'minimize' || value === 'quit';
}

/**
 * 解析存储中的关闭行为原文，缺失或非法时安全回退为每次询问。
 * @param raw 原始设置字符串。
 * @returns 已校验的关闭行为。
 */
export function resolveCloseBehavior(raw: string | null): CloseBehavior {
  if (raw === null) return 'ask';
  const trimmed = raw.trim();
  return isCloseBehavior(trimmed) ? trimmed : 'ask';
}

/** 读取当前生效的关闭主窗口行为偏好。@returns 关闭行为。 */
export function readCloseBehavior(): CloseBehavior {
  try {
    return resolveCloseBehavior(readClientSetting(closeBehaviorStorageKey));
  } catch {
    return 'ask';
  }
}

/**
 * 持久化关闭主窗口行为偏好；切回默认「每次询问」时清空覆盖键。
 * @param behavior 目标关闭行为。
 * @returns 是否写入成功。
 */
export function writeCloseBehavior(behavior: CloseBehavior): boolean {
  if (!isCloseBehavior(behavior)) return false;
  try {
    if (behavior === 'ask') removeClientSetting(closeBehaviorStorageKey);
    else writeClientSetting(closeBehaviorStorageKey, behavior);
  } catch {
    return false;
  }
  listeners.forEach((listener) => listener());
  return true;
}

/**
 * 持久化关闭主窗口行为偏好并等待单次落盘完成，避免先异步写入再二次 flush 触发双倍 IPC。
 * @param behavior 目标关闭行为。
 * @returns 落盘成功完成后的任务。
 */
export async function persistCloseBehavior(behavior: CloseBehavior): Promise<void> {
  if (!isCloseBehavior(behavior)) return;
  if (behavior === 'ask') {
    removeClientSetting(closeBehaviorStorageKey);
    await flushClientSettings();
  } else {
    await persistClientSetting(closeBehaviorStorageKey, behavior);
  }
  listeners.forEach((listener) => listener());
}

/**
 * 订阅关闭行为偏好变更（含跨窗 storage 同步）。
 * @param listener 变更通知回调。
 * @returns 取消订阅函数。
 */
export function subscribeCloseBehavior(listener: () => void): () => void {
  listeners.add(listener);
  /** 仅响应本设置键变更。@param event 浏览器存储事件。@returns 无返回值。 */
  function handleStorage(event: StorageEvent): void {
    if (event.key !== null && event.key !== closeBehaviorStorageKey) return;
    listener();
  }
  window.addEventListener('storage', handleStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', handleStorage);
  };
}

/**
 * React Hook：读取并更新主窗口关闭行为偏好。
 * @returns 当前关闭行为与保存方法。
 */
export function useCloseBehavior(): {
  readonly behavior: CloseBehavior;
  readonly selectBehavior: (next: CloseBehavior) => boolean;
} {
  const behavior = useSyncExternalStore(
    subscribeCloseBehavior,
    readCloseBehavior,
    () => 'ask' as const,
  );
  const selectBehavior = useCallback((next: CloseBehavior) => writeCloseBehavior(next), []);
  return { behavior, selectBehavior };
}
