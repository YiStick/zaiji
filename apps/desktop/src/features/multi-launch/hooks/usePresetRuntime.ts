/** @file 跨页面多开方案运行控制器，支持在工作台原地一键启动、重排、前置与关闭。 */
import { invoke } from '@tauri-apps/api/core';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLaunchWorkload } from '../../../shared/hooks/useLaunchWorkload';
import type { LayoutMonitor } from '../model/layout-types';
import type { MultiAccount } from '../model/multi-account-types';
import { summarizePresetRun } from '../model/preset-helpers';
import type { MultiPreset, PresetLaunchProgress, PresetRunSummary } from '../model/preset-types';
import type { InstanceStatus } from '../model/window-types';
import { executePresetBringToFront } from '../services/bring-to-front';
import {
  executePresetArrange,
  executePresetClose,
  executePresetLaunch,
  type PresetActionContext,
} from '../services/preset-actions';
import { useLaunchProgress } from './useLaunchProgress';
import { usePresetStatusPoller, type PolledPresetProfile } from './usePresetStatusPoller';

/** 空账号列表常量，防止未传入账号时重复触发轮询。 */
const emptyAccounts: MultiAccount[] = [];

/** 方案运行控制器支持的忙碌操作类型。 */
type PresetRuntimeBusy = '' | 'launch' | 'arrange' | 'close' | 'front';

/** 管理跨方案的实时运行态、显示器列表以及原地启动/重排/前置/关闭执行能力。
 * @param presets 已保存的全部方案列表。
 * @param accounts 已加载的共享账号档案。
 * @returns 运行状态、进度、提示以及方案级操作函数。
 */
export function usePresetRuntime(
  presets: readonly MultiPreset[],
  accounts: readonly MultiAccount[] = emptyAccounts,
) {
  /** workload 感知多开页或其他入口的原生启动任务，阻止并发冲突。 */
  const workload = useLaunchWorkload();
  /** states、monitors、busy、busyPresetId、busyPresetName 维护跨方案实时运行态与操作锁。 */
  const [states, setStates] = useState<Record<string, InstanceStatus>>({});
  const [monitors, setMonitors] = useState<LayoutMonitor[]>([]);
  const [busy, setBusy] = useState<PresetRuntimeBusy>('');
  const [busyPresetId, setBusyPresetId] = useState<string | null>(null);
  const [busyPresetName, setBusyPresetName] = useState('');
  /** error 与 notice 分别承载持久内联错误与右上角短时操作提示。 */
  const [error, setError] = useState('');
  const [notice, setNotice] = useState({ message: '', persistent: false });
  /** launching、cancelBatch、sized、initializing 为方案启动流程共享句柄。 */
  const launching = useLaunchProgress();
  const cancelBatch = useRef(false);
  const sized = useRef<Record<string, number>>({});
  const initializing = useRef(new Set<string>());
  /** 汇总跨方案去重后的窗口配置，供状态轮询与标题同步复用。 */
  const uniqueProfiles = useMemo(() => {
    /** map 按窗口标识去重，避免同一实例在多个方案中被重复轮询。 */
    const map = new Map<string, PolledPresetProfile>();
    for (const preset of presets) {
      preset.profiles.forEach((profile, index) => {
        if (!map.has(profile.id)) map.set(profile.id, { profile, index });
      });
    }
    return [...map.values()];
  }, [presets]);
  /** 更新右上角提示内容。@param message 提示文本。@param persistent 是否持久保留。@returns 无返回值。 */
  const setMessage = useCallback((message: string, persistent = false) => {
    setNotice({ message, persistent });
  }, []);
  /** 清空当前右上角操作提示。@returns 无返回值。 */
  const dismissMessage = useCallback(() => setMessage(''), [setMessage]);
  /** 读取当前系统显示器列表，失败保留空列表以便安全提示。@returns 刷新任务。 */
  const refreshMonitors = useCallback(async (): Promise<LayoutMonitor[]> => {
    try {
      /** items 为原生返回的显示器集合，非数组时回退空列表。 */
      const items = await invoke<LayoutMonitor[]>('list_layout_monitors');
      const valid = Array.isArray(items) ? items : [];
      setMonitors(valid);
      return valid;
    } catch {
      return [];
    }
  }, []);
  useEffect(() => {
    if (presets.length === 0) return;
    void refreshMonitors();
  }, [presets.length, refreshMonitors]);
  usePresetStatusPoller({
    profiles: uniqueProfiles,
    accounts,
    paused: Boolean(workload || busy),
    setStates,
  });
  /** 构造当前轮次执行上下文。@returns 动作上下文。 */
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
  /** 在当前页面原地启动或补启指定方案中勾选的未运行窗口。@param preset 目标方案。@returns 启动任务。 */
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
  /** 对方案内正在运行的已勾选窗口执行重排。@param preset 目标方案。@returns 是否成功。 */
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
  /** 将方案内正在运行的已勾选窗口按顺序提到前台并按需恢复最小化窗口。@param preset 目标方案。@returns 前置任务。 */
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
  /** 批量关闭方案内正在运行的已勾选窗口。@param preset 目标方案。@param force 是否强制结束。@returns 关闭任务。 */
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
  /** 汇总单个方案勾选窗口的运行态摘要。@param preset 目标方案。@returns 摘要对象。 */
  const getSummary = useCallback(
    (preset: MultiPreset): PresetRunSummary => summarizePresetRun(preset, states),
    [states],
  );
  /** progress 仅在存在活动启动方案时向标题栏进度弹窗透出。 */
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
