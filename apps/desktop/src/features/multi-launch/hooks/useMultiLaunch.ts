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

/** 未提供档案时复用稳定空列表，避免状态刷新因默认数组变化而重复启动。 */
const emptyAccounts: MultiAccount[] = [];

/** 管理当前方案的窗口配置与启动；所有修改实时自动保存到活动方案。
 * @param onWindowReady 新窗口完成尺寸初始化后应用当前布局。
 * @param accounts 当前账号档案，用于解析窗口自动标题。
 * @param preparePositions 为新建窗口提供同屏完整布局预设。
 * @param readLayoutTiming 读取本轮收尾数值诊断，旧任务不得沿用。
 * @param captureLayout 同一轮布局版本和实验配置。
 * @returns 配置、状态和窗口操作。
 */
export function useMultiLaunch(
  onWindowReady?: (profiles: WindowProfile[]) => Promise<boolean>,
  accounts: MultiAccount[] = emptyAccounts,
  preparePositions?: (profiles: WindowProfile[]) => Record<string, StartupPlacement>,
  readLayoutTiming?: () => StartupLayoutTiming | undefined,
  captureLayout?: () => StartupLayoutSession,
) {
  /** 从多开方案外部仓库订阅当前方案与共享目录，保证跨页同步。 */
  const presets = useMultiPresets();
  const saved: Saved = useMemo(
    () => ({ root: presets.root, profiles: presets.activePreset.profiles }),
    [presets.root, presets.activePreset.profiles],
  );
  const [states, setStates] = useState<Record<string, InstanceStatus>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  /** 操作反馈与是否需要手动确认；普通提示继续倒计时。 */
  const [notice, setNotice] = useState({ message: '', persistent: false });
  const setMessage = useCallback((message: string, persistent = false) => {
    setNotice({ message, persistent });
  }, []);
  const dismissMessage = useCallback(() => setMessage(''), [setMessage]);
  /** 是否为新启动的游戏启用 Windows 高 DPI 缩放覆盖。 */
  const [highDpi, setHighDpi] = useState(() => {
    try {
      return localStorage.getItem('pinganchong-multi-high-dpi') !== 'off';
    } catch {
      return true;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem('pinganchong-multi-high-dpi', highDpi ? 'on' : 'off');
    } catch {
      setError('无法保存高 DPI 设置，本次设置仍可使用。');
    }
  }, [highDpi]);
  /** 首次无记录打开时补写兼容配置；异常丢失守卫激活时禁止自动落盘空白默认窗。 */
  useEffect(() => {
    if (isConfigLossGuardActive()) return;
    try {
      if (readClientSetting(storageKey) === null)
        writeClientSetting(storageKey, JSON.stringify(saved));
    } catch {
      setError('无法保存窗口配置；本次修改可能在重启后丢失。');
    }
  }, [saved]);
  /** 记录已应用初始尺寸的进程；队列统一调整尺寸时轮询只更新状态和标题。 */
  const sized = useRef<Record<string, number>>({});
  const initializing = useRef(new Set<string>());
  useInstancePolling({
    profiles: saved.profiles,
    accounts,
    sized,
    initializing,
    setStates,
    setError,
  });
  /** 安全更新当前活动方案的窗口列表，写盘异常提示用户。@param updater 纯转换函数。@returns 无返回值。 */
  function mutateProfiles(updater: (profiles: WindowProfile[]) => WindowProfile[]): void {
    try {
      presets.updateActivePreset((preset) => ({ ...preset, profiles: updater(preset.profiles) }));
    } catch {
      setError('无法保存窗口配置；本次修改可能在重启后丢失。');
    }
  }
  /** 批量增加空实例配置，最多支持五十个配置。@param count 新增数量。@returns 无返回值。 */
  function add(count: number) {
    if (!Number.isInteger(count) || count < 1 || count > 50) {
      setError('新增数量请输入 1 到 50。');
      return;
    }
    setError('');
    mutateProfiles((previous) => {
      const amount = Math.min(count, 50 - previous.length);
      return [...previous, ...Array.from({ length: amount }, createWindowProfile)];
    });
  }
  /** 修改一个窗口的标题、尺寸、坐标或账号绑定。@param id 窗口标识。@param change 变更字段。@returns 无返回值。 */
  function update(id: string, change: WindowChange) {
    if ('accountId' in change) {
      if (busy || states[id]?.running || states[id] === undefined) {
        setError('请先关闭窗口并等待状态确认，再更换绑定。');
        return;
      }
      if (
        change.accountId &&
        saved.profiles.some(
          (profile) => profile.id !== id && profile.accountId === change.accountId,
        )
      ) {
        setError('该账号已绑定其他窗口，请先解除原绑定。');
        return;
      }
    }
    setError('');
    mutateProfiles((previous) =>
      previous.map((profile) => (profile.id === id ? { ...profile, ...change } : profile)),
    );
  }
  /** 批量保存预览中的相对坐标，保留未参与排列的窗口。@param positions 坐标列表。@returns 无返回值。 */
  function updatePositions(positions: Array<{ id: string; x: number; y: number }>) {
    mutateProfiles((previous) =>
      previous.map((profile) => {
        const position = positions.find((item) => item.id === profile.id);
        return position ? { ...profile, x: position.x, y: position.y } : profile;
      }),
    );
  }
  /** 更新一个或全部窗口的勾选状态。@param id 单个标识，空表示全选。@param selected 是否勾选。@returns 无返回值。 */
  function select(id: string | null, selected: boolean) {
    mutateProfiles((previous) =>
      previous.map((profile) =>
        id === null || profile.id === id ? { ...profile, selected } : profile,
      ),
    );
  }
  /** 移除已停止的窗口配置；保留磁盘实例目录。@param id 实例标识。@returns 无返回值。 */
  function remove(id: string) {
    mutateProfiles((previous) => previous.filter((profile) => profile.id !== id));
  }
  /** 打开系统目录选择器，验证成功后保存到所有方案共享的根目录。@returns 选择操作。 */
  async function chooseRoot() {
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
  /** 启动流程与配置管理分离，共用真实状态和反馈。 */
  const actions = useLaunchActions({
    captureLayout: captureLayout
      ? () => {
          const session = captureLayout();
          if (Object.values(states).some((state) => state.running))
            session.startupPlacements = () => ({});
          return session;
        }
      : undefined,
    readLayoutTiming,
    startupPlacements: (profiles) =>
      Object.values(states).some((state) => state.running)
        ? {}
        : (preparePositions?.(profiles) ?? {}),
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
