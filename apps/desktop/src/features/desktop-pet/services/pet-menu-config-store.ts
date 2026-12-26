/** @file 桌宠右键菜单外部订阅仓库，支持主窗口与桌宠独立窗口跨窗口实时同步。 */
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getClientCategoryLogger } from '../../../shared/logging/client-logger';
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

/** 跨窗口监听引用计数、单调写操作序号与清理函数。 */
let activeWatchers = 0;
let mutationSeq = 0;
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
  const seqAtStart = mutationSeq;
  if (isPetDesktop()) {
    try {
      const restored = parseClientSettings(await invoke<unknown>('get_client_settings'));
      if (mutationSeq !== seqAtStart) return snapshot;
      applyRawConfig(restored.values[PET_MENU_CONFIG_KEY] ?? null);
      return snapshot;
    } catch {
      /* 独立窗口在测试环境未模拟 get_client_settings 时回退至本地读取。 */
    }
  }
  if (mutationSeq !== seqAtStart) return snapshot;
  applyRawConfig(readClientSetting(PET_MENU_CONFIG_KEY));
  return snapshot;
}

/**
 * 保存最新菜单配置至持久化设置并广播跨窗口更新事件。
 * 携带单调 `mutationSeq` 防止先发后至的旧保存或并发刷新回包覆盖最新配置。
 * @param next 新的菜单配置。
 * @returns 落盘与广播完成任务。
 */
export async function savePetMenuConfig(next: PetMenuConfig): Promise<PetMenuConfig> {
  const seq = ++mutationSeq;
  const raw = serializePetMenuConfig(next);
  const normalized = parsePetMenuConfig(raw);
  const finalRaw = serializePetMenuConfig(normalized);
  await persistClientSetting(PET_MENU_CONFIG_KEY, finalRaw);
  if (seq === mutationSeq) {
    snapshot = normalized;
    serializedSnapshot = finalRaw;
    emitChange();
  }
  if (isPetDesktop()) {
    await invoke<void>('notify_pet_menu_config_changed');
  } else if (seq === mutationSeq) {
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
    })
      .then((stop) => {
        if (cancelled) stop();
        else unlisten = stop;
      })
      .catch((reason: unknown) => {
        getClientCategoryLogger('ui').warn('注册桌宠右键菜单跨窗同步监听失败', {
          context: { reason: String(reason) },
        });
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
  mutationSeq = 0;
  snapshot = parsePetMenuConfig(readClientSetting(PET_MENU_CONFIG_KEY));
  serializedSnapshot = serializePetMenuConfig(snapshot);
}
