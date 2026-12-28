/** @file 多开前台音量状态 Hook：120ms 尾随合并发送、单调请求序号与可见性感知后台状态轮询。 */
import { invoke } from '@tauri-apps/api/core';
import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { startVisibilityPoller } from '../services/visibility-poller';

const AUDIO_STORAGE_KEY = 'pinganchong-multi-audio-v1';
const AUDIO_SAVE_COALESCE_MS = 120;

/** 判断当前环境是否具备 Tauri 原生 IPC 运行时，非桌面网页预览不调用原生音量命令。 */
function hasTauriRuntime(): boolean {
  return typeof window !== 'undefined' && Object.hasOwn(window, '__TAURI_INTERNALS__');
}

/** 前台音量设置，仅影响由崽记启动及重启后核实恢复的游戏。 */
export interface AudioSettingsValue {
  /** 是否只让前台游戏发声。 */
  enabled: boolean;
  /** 前台游戏音量，范围为 0 至 100。 */
  volume: number;
}

/** 前台音量控制器返回值，允许父级在弹框关闭时继续维持后台音量同步。 */
export interface AudioSettingsController {
  readonly settings: AudioSettingsValue;
  readonly setSettings: Dispatch<SetStateAction<AudioSettingsValue>>;
  readonly error: string;
  readonly backendError: string;
  readonly routeMismatches: number;
}

/** 读取已保存设置，缺省为开启和 5%；已有自定义音量继续优先。 */
function loadSettings(): AudioSettingsValue {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(AUDIO_STORAGE_KEY) ?? 'null');
    if (
      typeof raw === 'object' &&
      raw !== null &&
      'enabled' in raw &&
      'volume' in raw &&
      typeof raw.enabled === 'boolean' &&
      typeof raw.volume === 'number' &&
      Number.isInteger(raw.volume) &&
      raw.volume >= 0 &&
      raw.volume <= 100
    ) {
      return { enabled: raw.enabled, volume: raw.volume };
    }
  } catch {
    /* 损坏的设置回退到默认值。 */
  }
  return { enabled: true, volume: 5 };
}

/**
 * 挂载并同步前台音量设置（乐观 UI + 120ms 尾随合并队列 + 单调请求序号）与按需可见性状态轮询。
 * @param enabled 为 false 时跳过全部副作用（由外部传入控制器时使用）。
 * @param pollStatus 是否启用 3 秒 `audio_status` 诊断轮询（设置弹框关闭或页面隐藏时暂停）。
 */
export function useAudioSettings(enabled = true, pollStatus = enabled): AudioSettingsController {
  const [settings, setSettings] = useState<AudioSettingsValue>(loadSettings);
  const [error, setError] = useState('');
  const [backendError, setBackendError] = useState('');
  const [routeMismatches, setRouteMismatches] = useState(0);

  const mountedRef = useRef(true);
  const saveSeqRef = useRef(0);
  const inFlightRef = useRef(false);
  const lastSentAtRef = useRef(0);
  const timerRef = useRef<number | undefined>(undefined);
  const pendingRef = useRef<{ readonly payload: AudioSettingsValue; readonly seq: number } | null>(
    null,
  );

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (timerRef.current !== undefined) {
        window.clearTimeout(timerRef.current);
        timerRef.current = undefined;
      }
    };
  }, []);

  useEffect(() => {
    if (!enabled) return;
    let storageFailed = false;
    try {
      localStorage.setItem(AUDIO_STORAGE_KEY, JSON.stringify(settings));
    } catch {
      storageFailed = true;
      setError('音量设置无法保存，重启后可能丢失。');
    }

    if (!hasTauriRuntime()) {
      if (!storageFailed) setError('');
      return;
    }

    const seq = ++saveSeqRef.current;
    pendingRef.current = { payload: settings, seq };

    const flushPending = (): void => {
      if (inFlightRef.current || !pendingRef.current || !mountedRef.current) return;
      const elapsed = Date.now() - lastSentAtRef.current;
      if (elapsed < AUDIO_SAVE_COALESCE_MS) {
        if (timerRef.current === undefined) {
          timerRef.current = window.setTimeout(() => {
            timerRef.current = undefined;
            flushPending();
          }, AUDIO_SAVE_COALESCE_MS - elapsed);
        }
        return;
      }
      const task = pendingRef.current;
      pendingRef.current = null;
      inFlightRef.current = true;
      lastSentAtRef.current = Date.now();
      void invoke('configure_audio', { ...task.payload })
        .then(() => {
          if (mountedRef.current && task.seq === saveSeqRef.current && !storageFailed) {
            setError('');
          }
        })
        .catch((reason: unknown) => {
          if (mountedRef.current && task.seq === saveSeqRef.current) {
            setError(`音量设置失败：${String(reason)}`);
          }
        })
        .finally(() => {
          inFlightRef.current = false;
          if (mountedRef.current && pendingRef.current) {
            flushPending();
          }
        });
    };

    flushPending();
  }, [enabled, settings]);

  useEffect(() => {
    if (!enabled || !pollStatus || !hasTauriRuntime()) return;
    let active = true;
    let refreshInFlight = false;
    async function refresh(): Promise<void> {
      if (refreshInFlight || document.hidden) return;
      refreshInFlight = true;
      try {
        const result = await invoke<{ error?: string | null; route_mismatches?: number }>(
          'audio_status',
        );
        if (active) {
          setBackendError(result?.error ?? '');
          setRouteMismatches(result?.route_mismatches ?? 0);
        }
      } catch (reason) {
        if (active) setBackendError(`音量状态不可用：${String(reason)}`);
      } finally {
        refreshInFlight = false;
      }
    }
    const stopPoller = startVisibilityPoller(() => void refresh(), 3000);
    return () => {
      active = false;
      stopPoller();
    };
  }, [enabled, pollStatus]);

  return { settings, setSettings, error, backendError, routeMismatches };
}
