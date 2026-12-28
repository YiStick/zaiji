/** @file 多开窗口配置与启动状态，直接绑定当前多开方案仓库并共享游戏目录。 */
import { invoke } from '@tauri-apps/api/core';
import { open } from '@tauri-apps/plugin-dialog';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  isConfigLossGuardActive,
  readClientSetting,
  writeClientSetting,
} from '../../../shared/preferences/client-settings';
import type { MultiAccount } from '../model/multi-account-types';
import type { StartupLayoutTiming } from '../model/startup-layout';
import type { StartupLayoutSession } from '../model/startup-session';
import type { StartupPlacement } from '../model/startup-task';
import type { InstanceStatus, WindowChange, WindowProfile } from '../model/window-types';
import { createWindowProfile, storageKey, type Saved } from '../services/window-config';
import { useInstancePolling } from './useInstancePolling';
import { useLaunchActions } from './useLaunchActions';
import { useMultiPresets } from './useMultiPresets';

/** 未提供档案时复用稳定空列表。 */
const emptyAccounts: MultiAccount[] = [];
/** 读取本地保存的高 DPI 覆盖开关，存储异常或未设置时默认开启。 */
const readInitialHighDpi = (): boolean => {
  try {
    return localStorage.getItem('pinganchong-multi-high-dpi') !== 'off';
  } catch {
    return true;
  }
};

/** 管理当前方案的窗口配置与启动（active 为 false 时暂停后台轮询），修改实时自动保存到活动方案。 */
export function useMultiLaunch(
  onWindowReady?: (profiles: WindowProfile[]) => Promise<boolean>,
  accounts: MultiAccount[] = emptyAccounts,
  preparePositions?: (profiles: WindowProfile[]) => Record<string, StartupPlacement>,
  readLayoutTiming?: () => StartupLayoutTiming | undefined,
  captureLayout?: () => StartupLayoutSession,
  active = true,
) {
  const presets = useMultiPresets();
  const saved: Saved = useMemo(
    () => ({ root: presets.root, profiles: presets.activePreset.profiles }),
    [presets.root, presets.activePreset.profiles],
  );
  const [states, setStates] = useState<Record<string, InstanceStatus>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [notice, setNotice] = useState({ message: '', persistent: false });
  const setMessage = useCallback(
    (message: string, persistent = false) => setNotice({ message, persistent }),
    [],
  );
  const dismissMessage = useCallback(() => setMessage(''), [setMessage]);
  const [highDpi, setHighDpi] = useState(readInitialHighDpi);
  useEffect(() => {
    try {
      localStorage.setItem('pinganchong-multi-high-dpi', highDpi ? 'on' : 'off');
    } catch {
      setError('无法保存高 DPI 设置，本次设置仍可使用。');
    }
  }, [highDpi]);
  useEffect(() => {
    if (isConfigLossGuardActive() || readClientSetting(storageKey) !== null) return;
    try {
      writeClientSetting(storageKey, JSON.stringify(saved));
    } catch {
      setError('无法保存窗口配置；本次修改可能在重启后丢失。');
    }
  }, [saved]);
  const sized = useRef<Record<string, number>>({});
  const initializing = useRef(new Set<string>());
  useInstancePolling({
    profiles: saved.profiles,
    accounts,
    sized,
    initializing,
    active,
    setStates,
    setError,
  });
  /** 安全更新当前活动方案的窗口列表，写盘异常提示用户。 */
  function mutateProfiles(updater: (profiles: WindowProfile[]) => WindowProfile[]): void {
    try {
      presets.updateActivePreset((preset) => ({ ...preset, profiles: updater(preset.profiles) }));
    } catch {
      setError('无法保存窗口配置；本次修改可能在重启后丢失。');
    }
  }
  /** 批量增加空实例配置，最多支持五十个配置。 */
  function add(count: number): void {
    if (!Number.isInteger(count) || count < 1 || count > 50) {
      setError('新增数量请输入 1 到 50。');
      return;
    }
    setError('');
    mutateProfiles((previous) => [
      ...previous,
      ...Array.from({ length: Math.min(count, 50 - previous.length) }, createWindowProfile),
    ]);
  }
  /** 修改一个窗口的标题、尺寸、坐标或账号绑定。 */
  function update(id: string, change: WindowChange): void {
    if ('accountId' in change) {
      if (busy || states[id]?.running || states[id] === undefined) {
        setError('请先关闭窗口并等待状态确认，再更换绑定。');
        return;
      }
      if (
        change.accountId &&
        saved.profiles.some((p) => p.id !== id && p.accountId === change.accountId)
      ) {
        setError('该账号已绑定其他窗口，请先解除原绑定。');
        return;
      }
    }
    setError('');
    mutateProfiles((prev) => prev.map((p) => (p.id === id ? { ...p, ...change } : p)));
  }
  /** 批量保存预览中的相对坐标，保留未参与排列的窗口。 */
  function updatePositions(positions: Array<{ id: string; x: number; y: number }>): void {
    mutateProfiles((prev) =>
      prev.map((profile) => {
        const pos = positions.find((item) => item.id === profile.id);
        return pos ? { ...profile, x: pos.x, y: pos.y } : profile;
      }),
    );
  }
  /** 更新一个或全部窗口的勾选状态。 */
  const select = (id: string | null, selected: boolean): void =>
    mutateProfiles((prev) =>
      prev.map((p) => (id === null || p.id === id ? { ...p, selected } : p)),
    );
  /** 移除已停止的窗口配置；保留磁盘实例目录。 */
  const remove = (id: string): void => mutateProfiles((prev) => prev.filter((p) => p.id !== id));
  /** 打开系统目录选择器，验证成功后保存到所有方案共享的根目录。 */
  async function chooseRoot(): Promise<void> {
    setBusy('directory');
    setError('');
    try {
      const selected = await open({
        directory: true,
        multiple: false,
        title: '选择阴阳师游戏安装目录',
        defaultPath: saved.root || undefined,
      });
      if (!selected) return;
      await invoke('validate_game_root', { root: selected });
      presets.setRoot(selected);
    } finally {
      setBusy('');
    }
  }
  const hasRunning = Object.values(states).some((state) => state.running);
  const actions = useLaunchActions({
    captureLayout: captureLayout
      ? () => {
          const session = captureLayout();
          if (hasRunning) session.startupPlacements = () => ({});
          return session;
        }
      : undefined,
    readLayoutTiming,
    startupPlacements: (profiles) => (hasRunning ? {} : (preparePositions?.(profiles) ?? {})),
    presetId: presets.activeId,
    saved,
    highDpi,
    sized,
    initializing,
    setStates,
    setError,
    setBusy,
    setMessage,
    onWindowReady,
    accounts,
  });
  return {
    saved,
    states,
    error,
    busy,
    message: notice.message,
    messagePersistent: notice.persistent,
    dismissMessage,
    add,
    select,
    remove,
    update,
    updatePositions,
    chooseRoot,
    highDpi,
    setHighDpi,
    ...actions,
  };
}
