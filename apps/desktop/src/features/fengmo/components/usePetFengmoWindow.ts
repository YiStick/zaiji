/** @file 逢魔悬浮查题小窗的原生桥接与持久化 Hook：管理三档透明度、跟随桌崽、动态拟合高度与唤起聚焦。 */
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  measurePetFengmoHeight,
  PET_FENGMO_MAX_HEIGHT,
  PET_FENGMO_MIN_HEIGHT,
} from './pet-fengmo-measure';

export { measurePetFengmoHeight, PET_FENGMO_MAX_HEIGHT, PET_FENGMO_MIN_HEIGHT };

/** 逢魔小窗三档透明度枚举。 */
export type PetFengmoOpacity = 'light' | 'medium' | 'solid';

/** 持久化透明度的本地存储键名。 */
export const PET_FENGMO_OPACITY_KEY = 'zaiji-pet-fengmo-opacity';

/** 三档透明度的中文按钮标签。 */
export const PET_FENGMO_OPACITY_LABELS: Readonly<Record<PetFengmoOpacity, string>> = {
  light: '轻透',
  medium: '半透',
  solid: '清晰',
};

/** 透明度循环切换顺序：半透 → 轻透 → 清晰 → 半透。 */
const OPACITY_CYCLE: readonly PetFengmoOpacity[] = ['medium', 'light', 'solid'];

/** 判断当前是否处于 Tauri 桌面客户端环境。@returns 是否可用原生命令与事件。 */
export function isFengmoDesktop(): boolean {
  return Object.prototype.hasOwnProperty.call(window, '__TAURI_INTERNALS__');
}

/** 从 localStorage 读取已保存的透明度档位，非法或不可用时回退 `'medium'`。@returns 合法透明度档位。 */
function readSavedOpacity(): PetFengmoOpacity {
  try {
    const raw = localStorage.getItem(PET_FENGMO_OPACITY_KEY);
    if (raw === 'light' || raw === 'medium' || raw === 'solid') return raw;
  } catch {
    /* 存储受限时静默回退默认半透档位。 */
  }
  return 'medium';
}

/** Hook 输入参数：控制展开态、布局变化标识、聚焦回调与可选外部关闭回调。 */
interface UsePetFengmoWindowOptions {
  readonly expanded: boolean;
  /** 查询结果或提示变化签名，用于驱动高度重测与观察器重绑。 */
  readonly layoutKey?: string;
  readonly onFocusSearch: () => void;
  readonly onClose?: () => void;
}

/**
 * 统一管理逢魔悬浮小窗的透明度持久化、跟随桌崽状态、动态内容拟合高度、Esc 关闭与原生聚焦事件。
 * @param options 展开状态、布局变化标识与事件回调。
 * @returns 测量引用、透明度、跟随状态及交互操作。
 */
export function usePetFengmoWindow({
  expanded,
  layoutKey,
  onFocusSearch,
  onClose,
}: UsePetFengmoWindowOptions) {
  const [opacity, setOpacity] = useState<PetFengmoOpacity>(readSavedOpacity);
  const [followPet, setFollowPet] = useState(true);
  /** popupRef/bodyRef 用于测量真实内容高度；lastSyncedSizeRef 用于去重原生尺寸同步 IPC。 */
  const popupRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLElement>(null);
  const lastSyncedSizeRef = useRef<{ expanded: boolean; height: number } | null>(null);

  /** 循环切换三档透明度并同步持久化到 localStorage。@returns 无返回值。 */
  const cycleOpacity = useCallback((): void => {
    setOpacity((prev) => {
      const next = OPACITY_CYCLE[(OPACITY_CYCLE.indexOf(prev) + 1) % OPACITY_CYCLE.length];
      try {
        localStorage.setItem(PET_FENGMO_OPACITY_KEY, next);
      } catch {
        /* 写入异常时不阻塞当前切换。 */
      }
      return next;
    });
  }, []);

  /** 切换是否跟随桌崽，在桌面端同步调用原生 `set_pet_fengmo_follow`。@returns 切换任务。 */
  const toggleFollow = useCallback(async (): Promise<void> => {
    const target = !followPet;
    if (!isFengmoDesktop()) {
      setFollowPet(target);
      return;
    }
    try {
      const confirmed = await invoke<boolean>('set_pet_fengmo_follow', { follow: target });
      setFollowPet(typeof confirmed === 'boolean' ? confirmed : target);
    } catch {
      /* 原生切换失败时保持现有状态。 */
    }
  }, [followPet]);

  /** 关闭浮窗；原生端隐藏并通知后端。@returns 关闭任务。 */
  const handleClose = useCallback(async (): Promise<void> => {
    if (onClose) {
      onClose();
      return;
    }
    if (isFengmoDesktop()) {
      try {
        await invoke('close_pet_fengmo');
      } catch {
        /* 关闭命令异常时不阻断界面操作。 */
      }
    }
  }, [onClose]);

  /** 挂载时从原生端同步当前跟随状态。 */
  useEffect(() => {
    if (!isFengmoDesktop()) return;
    let active = true;
    void invoke<boolean>('get_pet_fengmo_follow')
      .then((value) => {
        if (active && typeof value === 'boolean') setFollowPet(value);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  /** 随关键词、结果列表与 DOM 尺寸变化实时测量自然高度，并去重同步原生窗口尺寸。 */
  useLayoutEffect(() => {
    if (!isFengmoDesktop()) return;
    const syncHeight = (): void => {
      const height = measurePetFengmoHeight(popupRef.current, bodyRef.current, expanded);
      const prev = lastSyncedSizeRef.current;
      if (prev && prev.expanded === expanded && prev.height === height) return;
      lastSyncedSizeRef.current = { expanded, height };
      void invoke('set_pet_fengmo_expanded', { expanded, height }).catch(() => undefined);
    };
    syncHeight();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(syncHeight);
    if (popupRef.current) observer.observe(popupRef.current);
    if (bodyRef.current) {
      observer.observe(bodyRef.current);
      if (bodyRef.current.firstElementChild) observer.observe(bodyRef.current.firstElementChild);
    }
    return () => observer.disconnect();
  }, [expanded, layoutKey]);

  /** 全局按 Escape 快速关闭浮窗，避免查完题仍遮挡游戏画面。 */
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent): void {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      void handleClose();
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleClose]);

  /** 监听桌崽右键二次唤起聚焦事件。 */
  useEffect(() => {
    if (!isFengmoDesktop()) return;
    let active = true;
    let stop: (() => void) | undefined;
    void listen('pet-fengmo-focus', onFocusSearch)
      .then((unlisten) => {
        if (active) stop = unlisten;
        else unlisten();
      })
      .catch(() => undefined);
    return () => {
      active = false;
      stop?.();
    };
  }, [onFocusSearch]);

  return { popupRef, bodyRef, opacity, followPet, cycleOpacity, toggleFollow, handleClose };
}
