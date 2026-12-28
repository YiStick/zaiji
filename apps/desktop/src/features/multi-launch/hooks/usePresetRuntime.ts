/** @file 跨页面多开方案运行控制器，支持在工作台原地一键启动、重排、前置与关闭。 */
import { invoke } from '@tauri-apps/api/core';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useLaunchWorkload } from '../../../shared/hooks/useLaunchWorkload';
import type { LayoutMonitor } from '../model/layout-types';
import type { MultiAccount } from '../model/multi-account-types';
import { summarizePresetRun } from '../model/preset-helpers';
import type { MultiPreset, PresetLaunchProgress, PresetRunSummary } from '../model/preset-types';
import type { InstanceStatus } from '../model/window-types';
import { executePresetBringToFront } from '../services/bring-to-front';
import { collectAuthoritativePresetProfiles } from '../services/launched-preset-titles';
import {
  executePresetArrange,
  executePresetClose,
  executePresetLaunch,
  type PresetActionContext,
} from '../services/preset-actions';
import { readPresetsStore, subscribePresets } from '../services/preset-store';
import { useLaunchProgress } from './useLaunchProgress';
import { usePresetStatusPoller } from './usePresetStatusPoller';

/** 空账号列表常量，防止未传入账号时重复触发轮询。 */
const emptyAccounts: MultiAccount[] = [];
/** 读取当前激活方案标识，供跨方案去重按激活方案优先仲裁恢复窗口标题。 */
const readActivePresetId = (): string => readPresetsStore().activeId;
/** 方案运行控制器支持的忙碌操作类型。 */
type PresetRuntimeBusy = '' | 'launch' | 'arrange' | 'close' | 'front';

/**
 * 管理跨方案的实时运行态、显示器列表以及原地启动/重排/前置/关闭执行能力。
 * @param presets 已保存的全部方案列表。
 * @param accounts 已加载的共享账号档案。
 * @returns 运行状态、进度、提示以及方案级操作函数。
 */
export function usePresetRuntime(
  presets: readonly MultiPreset[],
  accounts: readonly MultiAccount[] = emptyAccounts,
) {
  const workload = useLaunchWorkload();
  const activeId = useSyncExternalStore(subscribePresets, readActivePresetId, readActivePresetId);
  const [states, setStates] = useState<Record<string, InstanceStatus>>({});
  const [monitors, setMonitors] = useState<LayoutMonitor[]>([]);
  const [busy, setBusy] = useState<PresetRuntimeBusy>('');
  const [busyPresetId, setBusyPresetId] = useState<string | null>(null);
  const [busyPresetName, setBusyPresetName] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState({ message: '', persistent: false });
  const launching = useLaunchProgress();
  const cancelBatch = useRef(false);
  const sized = useRef<Record<string, number>>({});
  const initializing = useRef(new Set<string>());
  /** 按激活方案优先去重汇总跨方案窗口配置，与多开页和后台标题同步保持单一权威基线。 */
  const uniqueProfiles = useMemo(
    () => collectAuthoritativePresetProfiles(presets, activeId),
    [presets, activeId],
  );
  const setMessage = useCallback((message: string, persistent = false) => {
    setNotice({ message, persistent });
  }, []);
  const dismissMessage = useCallback(() => setMessage(''), [setMessage]);
  /** 读取当前系统显示器列表，失败保留空列表以便安全提示。 */
  const refreshMonitors = useCallback(async (): Promise<LayoutMonitor[]> => {
    try {
      const items = await invoke<LayoutMonitor[]>('list_layout_monitors');
      const valid = Array.isArray(items) ? items : [];
      setMonitors(valid);
      return valid;
    } catch {
      return [];
    }
  }, []);
  useEffect(() => {
    if (presets.length > 0) void refreshMonitors();
  }, [presets.length, refreshMonitors]);
  usePresetStatusPoller({
    profiles: uniqueProfiles,
    accounts,
    paused: Boolean(workload || busy),
    setStates,
  });
  const buildContext = useCallback(
    (): PresetActionContext => ({
      accounts,
      monitors,
      states,
      sized,
      initializing,
      cancelBatch,
      launching,
      setStates,
      setError,
      setMessage,
      setBusy,
      refreshMonitors,
    }),
    [accounts, launching, monitors, refreshMonitors, setMessage, states],
  );
  /** 在当前页面原地启动或补启指定方案中勾选的未运行窗口。 */
  const launchPreset = useCallback(
    async (preset: MultiPreset): Promise<void> => {
      if (workload || busy || initializing.current.size > 0) return;
      setBusy('launch');
      setBusyPresetId(preset.id);
      setBusyPresetName(preset.name);
      setError('');
      setMessage('');
      try {
        await executePresetLaunch(preset, buildContext());
      } finally {
        setBusy('');
        setBusyPresetId(null);
        setBusyPresetName('');
      }
    },
    [buildContext, busy, setMessage, workload],
  );
  /** 对方案内正在运行的已勾选窗口执行重排。 */
  const arrangePreset = useCallback(
    async (preset: MultiPreset): Promise<boolean> => {
      if (workload || busy) return false;
      setBusy('arrange');
      setBusyPresetId(preset.id);
      setError('');
      setMessage('');
      try {
        return await executePresetArrange(preset, buildContext());
      } finally {
        setBusy('');
        setBusyPresetId(null);
      }
    },
    [buildContext, busy, setMessage, workload],
  );
  /** 将方案内正在运行的已勾选窗口按顺序提到前台并按需恢复最小化窗口。 */
  const bringPresetToFront = useCallback(
    async (preset: MultiPreset): Promise<void> => {
      if (workload || busy) return;
      setBusy('front');
      setBusyPresetId(preset.id);
      setError('');
      setMessage('');
      try {
        await executePresetBringToFront(preset, buildContext());
      } finally {
        setBusy('');
        setBusyPresetId(null);
      }
    },
    [buildContext, busy, setMessage, workload],
  );
  /** 批量关闭方案内正在运行的已勾选窗口。 */
  const closePreset = useCallback(
    async (preset: MultiPreset, force = true): Promise<void> => {
      if (workload || busy) return;
      setBusy('close');
      setBusyPresetId(preset.id);
      setError('');
      setMessage('');
      try {
        await executePresetClose(preset, force, buildContext());
      } finally {
        setBusy('');
        setBusyPresetId(null);
      }
    },
    [buildContext, busy, setMessage, workload],
  );
  const getSummary = useCallback(
    (preset: MultiPreset): PresetRunSummary => summarizePresetRun(preset, states),
    [states],
  );
  const progress: PresetLaunchProgress | null =
    launching.progress && busyPresetId
      ? { ...launching.progress, presetId: busyPresetId, presetName: busyPresetName }
      : null;
  return {
    states,
    monitors,
    busy: busy || (workload ? 'launch' : ''),
    busyPresetId,
    progress,
    message: notice.message,
    messagePersistent: notice.persistent,
    error,
    dismissMessage,
    cancelBatch,
    refreshMonitors,
    launchPreset,
    arrangePreset,
    bringPresetToFront,
    closePreset,
    getSummary,
  };
}
