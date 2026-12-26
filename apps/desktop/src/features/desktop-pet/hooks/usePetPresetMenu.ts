/** @file 桌宠右键多开方案按需探测与主窗反馈监听 Hook，打开菜单时并发检查全部方案运行态。 */
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLaunchWorkload } from '../../../shared/hooks/useLaunchWorkload';
import { getClientCategoryLogger } from '../../../shared/logging/client-logger';
import {
  buildPetFrontMenuEntry,
  buildPetPresetMenuEntry,
  collectSelectedProfileIds,
  parsePresetSettingsFromClientSettings,
  readPresetsStore,
  readSharedGameRoot,
  type InstanceStatus,
  type PetPresetMenuEntry,
  type PresetSettingsSnapshot,
} from '../../multi-launch/presets';
import { isPetDesktop } from '../services/pet-bridge';
import {
  PET_PRESET_FEEDBACK_EVENT,
  type PetPresetAction,
  type PetPresetFeedbackPayload,
} from '../services/pet-menu-actions';

/** 校验来自跨窗事件的反馈载荷。@param value 未知载荷。@returns 合法载荷或空值。 */
function parseFeedbackPayload(value: unknown): PetPresetFeedbackPayload | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (
    (record.level !== 'info' && record.level !== 'error') ||
    typeof record.message !== 'string' ||
    !record.message.trim()
  )
    return null;
  return { level: record.level, message: record.message.trim() };
}

/** 读取本地或浏览器存储中的多开方案回退快照。@returns 多开方案与共享目录快照。 */
function readFallbackPresetSnapshot(): PresetSettingsSnapshot {
  const store = readPresetsStore();
  return {
    activeId: store.activeId,
    presets: store.presets,
    root: readSharedGameRoot(),
  };
}

/** 校验 `instance_status` 原生返回值是否为合法进程状态。@param value 未知结果。@returns 进程状态或空值。 */
function parseInstanceStatus(value: unknown): InstanceStatus | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (typeof record.running !== 'boolean') return null;
  const pid = typeof record.pid === 'number' ? record.pid : null;
  const recovered = typeof record.recovered === 'boolean' ? record.recovered : undefined;
  return { pid, running: record.running, recovered };
}

/** 桌宠右键多开启停与窗口前置双入口组合状态。 */
export interface PetPresetMenus {
  /** 「一键启停多开」自适应入口。 */
  readonly launchMenu: PetPresetMenuEntry;
  /** 第一层级「前置多开窗口」自适应入口。 */
  readonly frontMenu: PetPresetMenuEntry;
}

/**
 * 仅在桌宠右键菜单挂载时按需拉取权威多开方案、共享目录与全部方案去重勾选窗实时运行态，同时生成启停与前置入口。
 * @param pendingAction 桌宠侧瞬态防连点动作锁（启动中、前置中或关闭中）。
 * @returns 启停与前置两个顶层菜单条目。
 */
export function usePetPresetMenus(pendingAction: '' | PetPresetAction = ''): PetPresetMenus {
  const workload = useLaunchWorkload();
  const [snapshot, setSnapshot] = useState<PresetSettingsSnapshot>(readFallbackPresetSnapshot);
  const [states, setStates] = useState<Record<string, InstanceStatus>>({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    /** active 防止菜单快速关闭后写入过期异步状态。 */
    let active = true;
    async function load(): Promise<void> {
      let resolved: PresetSettingsSnapshot;
      if (isPetDesktop()) {
        try {
          resolved = parsePresetSettingsFromClientSettings(
            await invoke<unknown>('get_client_settings'),
          );
        } catch {
          resolved = readFallbackPresetSnapshot();
        }
      } else {
        resolved = readFallbackPresetSnapshot();
      }
      if (!active) return;
      setSnapshot(resolved);

      const profileIds = collectSelectedProfileIds(resolved.presets);
      if (profileIds.length === 0) {
        setStates({});
        setLoading(false);
        return;
      }
      if (!isPetDesktop()) {
        const webStates: Record<string, InstanceStatus> = {};
        for (const id of profileIds) webStates[id] = { pid: null, running: false };
        setStates(webStates);
        setLoading(false);
        return;
      }
      /** 并发探测全部方案去重后的勾选窗口运行态，单窗查询异常保持未知态由状态机兜底。 */
      const entries = await Promise.all(
        profileIds.map(async (id): Promise<readonly [string, InstanceStatus | null]> => {
          try {
            const raw = await invoke<unknown>('instance_status', { id });
            return [id, parseInstanceStatus(raw)];
          } catch {
            return [id, null];
          }
        }),
      );
      if (!active) return;
      const nextStates: Record<string, InstanceStatus> = {};
      for (const [id, status] of entries) {
        if (status) nextStates[id] = status;
      }
      setStates(nextStates);
      setLoading(false);
    }
    void load();
    return () => {
      active = false;
    };
  }, []);

  return useMemo<PetPresetMenus>(() => {
    const input = {
      presets: snapshot.presets,
      states,
      rootConfigured: Boolean(snapshot.root.trim()),
      loading,
      isLaunchBusy: workload,
      pendingAction,
    };
    return {
      launchMenu: buildPetPresetMenuEntry(input),
      frontMenu: buildPetFrontMenuEntry(input),
    };
  }, [loading, pendingAction, snapshot, states, workload]);
}

/**
 * 仅返回桌宠右键「一键启停多开」自适应单入口（兼容既有单入口调用方）。
 * @param pendingAction 桌宠侧瞬态防连点动作锁。
 * @returns 自适应单入口的顶层动作或子菜单结构。
 */
export function usePetPresetMenu(pendingAction: '' | PetPresetAction = ''): PetPresetMenuEntry {
  return usePetPresetMenus(pendingAction).launchMenu;
}

/**
 * 在桌宠生命周期内持续监听主窗口回推的多开执行反馈，通过气泡和错误条告知用户。
 * @param onInfo 常规气泡提示回调。
 * @param onError 错误条展示回调。
 * @returns 无返回值。
 */
export function usePetPresetFeedback(
  onInfo: (message: string) => void,
  onError: (message: string) => void,
): void {
  const callbacks = useRef({ onInfo, onError });
  callbacks.current = { onInfo, onError };

  useEffect(() => {
    const handlePayload = (raw: unknown): void => {
      const payload = parseFeedbackPayload(raw);
      if (!payload) return;
      if (payload.level === 'error') {
        callbacks.current.onError(payload.message);
      } else {
        callbacks.current.onError('');
        callbacks.current.onInfo(payload.message);
      }
    };
    if (isPetDesktop()) {
      let cancelled = false;
      let unlisten: (() => void) | undefined;
      void listen<unknown>(PET_PRESET_FEEDBACK_EVENT, (event) => {
        handlePayload(event.payload);
      })
        .then((stop) => {
          if (cancelled) stop();
          else unlisten = stop;
        })
        .catch((reason: unknown) => {
          getClientCategoryLogger('ui').warn('注册桌宠多开反馈监听失败', {
            context: { reason: String(reason) },
          });
        });
      return () => {
        cancelled = true;
        unlisten?.();
      };
    }
    const onWebFeedback = (event: Event): void => {
      if (event instanceof CustomEvent) handlePayload(event.detail);
    };
    window.addEventListener(PET_PRESET_FEEDBACK_EVENT, onWebFeedback);
    return () => window.removeEventListener(PET_PRESET_FEEDBACK_EVENT, onWebFeedback);
  }, []);
}
