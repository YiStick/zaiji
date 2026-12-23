/** @file 桌宠右键菜单外部订阅仓库，支持主窗口与桌宠独立窗口跨窗口实时同步。 */
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import {
  persistClientSetting,
  readClientSetting,
} from '../../../shared/preferences/client-settings';
import { parseClientSettings } from '../../../shared/preferences/client-settings-schema';
import {
  defaultPetMenuConfig,
  parsePetMenuConfig,
  PET_MENU_CONFIG_EVENT,
  PET_MENU_CONFIG_KEY,
  serializePetMenuConfig,
  type PetMenuConfig,
} from '../model/pet-menu-config';
import { isPetDesktop } from './pet-bridge';

/** 订阅者集合；与 `useSyncExternalStore` 协同工作。 */
const listeners = new Set<() => void>();

/** 当前内存快照及原始序列化缓存，保证快照引用稳定避免无意义重渲染。 */
let snapshot: PetMenuConfig = parsePetMenuConfig(readClientSetting(PET_MENU_CONFIG_KEY));
let serializedSnapshot = serializePetMenuConfig(snapshot);

/** 跨窗口监听引用计数与清理函数。 */
let activeWatchers = 0;
let stopCrossWindow: (() => void) | undefined;

/** 通知所有 React 订阅方重新读取快照。@returns 无返回值。 */
function emitChange(): void {
  listeners.forEach((listener) => listener());
}

/** 应用新的原始配置文本，仅在内容确实变化时刷新引用并通知订阅方。@param raw 原始 JSON。@returns 无返回值。 */
function applyRawConfig(raw: string | null | undefined): void {
  const next = parsePetMenuConfig(raw);
  const nextSerialized = serializePetMenuConfig(next);
  if (nextSerialized === serializedSnapshot) return;
  snapshot = next;
  serializedSnapshot = nextSerialized;
  emitChange();
}

/**
 * 主动从磁盘独立设置或本地存储重新拉取权威菜单配置。
 * 独立桌宠窗口未初始化主窗 `client-settings` 缓存时，此方法直接读取原生配置文件确保一致。
 * @returns 同步后的最新菜单配置。
 */
export async function refreshPetMenuConfig(): Promise<PetMenuConfig> {
  if (isPetDesktop()) {
    try {
      const restored = parseClientSettings(await invoke<unknown>('get_client_settings'));
      applyRawConfig(restored.values[PET_MENU_CONFIG_KEY] ?? null);
      return snapshot;
    } catch {
      /* 独立窗口在测试环境未模拟 get_client_settings 时回退至本地读取。 */
    }
  }
  applyRawConfig(readClientSetting(PET_MENU_CONFIG_KEY));
  return snapshot;
}

/**
 * 保存最新菜单配置至持久化设置并广播跨窗口更新事件。
 * 桌面端等待 `persistClientSetting` 落盘完成后再通知桌宠窗口，杜绝读写竞态。
 * @param next 新的菜单配置。
 * @returns 落盘与广播完成任务。
 */
export async function savePetMenuConfig(next: PetMenuConfig): Promise<PetMenuConfig> {
  /** normalized 再次经解析规范化，确保不丢失隐藏或新增条目。 */
  const raw = serializePetMenuConfig(next);
  const normalized = parsePetMenuConfig(raw);
  const finalRaw = serializePetMenuConfig(normalized);
  await persistClientSetting(PET_MENU_CONFIG_KEY, finalRaw);
  snapshot = normalized;
  serializedSnapshot = finalRaw;
  emitChange();
  if (isPetDesktop()) {
    await invoke<void>('notify_pet_menu_config_changed');
  } else {
    window.dispatchEvent(new Event(PET_MENU_CONFIG_EVENT));
  }
  return snapshot;
}

/**
 * 重置右键菜单为默认可见与默认顺序并同步至桌宠窗口。
 * @returns 重置后的默认菜单配置。
 */
export async function resetPetMenuConfig(): Promise<PetMenuConfig> {
  return savePetMenuConfig(defaultPetMenuConfig());
}

/** 启动一次跨窗口监听（按引用计数共享），收到通知后自动刷新内存快照。@returns 无返回值。 */
function ensureCrossWindowSync(): void {
  if (activeWatchers > 0) return;
  if (isPetDesktop()) {
    let cancelled = false;
    let unlisten: (() => void) | undefined;
    void listen<unknown>(PET_MENU_CONFIG_EVENT, () => {
      void refreshPetMenuConfig();
    }).then((stop) => {
      if (cancelled) stop();
      else unlisten = stop;
    });
    stopCrossWindow = () => {
      cancelled = true;
      unlisten?.();
    };
  } else {
    const onWebEvent = (): void => {
      applyRawConfig(readClientSetting(PET_MENU_CONFIG_KEY));
    };
    window.addEventListener(PET_MENU_CONFIG_EVENT, onWebEvent);
    stopCrossWindow = () => window.removeEventListener(PET_MENU_CONFIG_EVENT, onWebEvent);
  }
}

/**
 * 供 `useSyncExternalStore` 使用的订阅入口，同时维护跨窗口同步监听生命周期。
 * @param listener 状态变化回调。
 * @returns 取消订阅方法。
 */
export function subscribePetMenuConfig(listener: () => void): () => void {
  ensureCrossWindowSync();
  activeWatchers++;
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    activeWatchers = Math.max(0, activeWatchers - 1);
    if (activeWatchers === 0) {
      stopCrossWindow?.();
      stopCrossWindow = undefined;
    }
  };
}

/**
 * 供 `useSyncExternalStore` 读取的同步配置快照。
 * @returns 当前稳定的菜单配置对象。
 */
export function getPetMenuConfigSnapshot(): PetMenuConfig {
  return snapshot;
}

/**
 * 仅用于单元测试重置模块内存状态，避免用例间污染。
 * @returns 无返回值。
 */
export function resetPetMenuStoreForTest(): void {
  snapshot = parsePetMenuConfig(readClientSetting(PET_MENU_CONFIG_KEY));
  serializedSnapshot = serializePetMenuConfig(snapshot);
}
