/** @file 只轮询实例状态并按变化同步标题，页面切入后台隐藏或主窗不可见时自动暂停。 */
import { invoke } from '@tauri-apps/api/core';
import type { Dispatch, RefObject, SetStateAction } from 'react';
import { useEffect, useRef } from 'react';
import { useLaunchWorkload } from '../../../shared/hooks/useLaunchWorkload';
import type { MultiAccount } from '../model/multi-account-types';
import { reuseSnapshot } from '../model/snapshot-equality';
import type { InstanceStatus, WindowProfile } from '../model/window-types';
import {
  clearLaunchedWindowOwner,
  syncPolledWindowTitle,
} from '../services/launched-preset-titles';
import { startVisibilityPoller } from '../services/visibility-poller';

/** 轮询依赖及状态提交接口。 */
interface PollingOptions {
  /** 当前持久窗口配置。 */
  readonly profiles: WindowProfile[];
  /** 核实过的账号档案。 */
  readonly accounts: MultiAccount[];
  /** 已初始化的进程代次。 */
  readonly sized: RefObject<Record<string, number>>;
  /** 启动队列正在初始化的窗口。 */
  readonly initializing: RefObject<Set<string>>;
  /** 常驻多开页是否处于前台可见态，隐藏时暂停后台轮询避免与工作台争抢。 */
  readonly active?: boolean;
  /** 提交状态。 */
  readonly setStates: Dispatch<SetStateAction<Record<string, InstanceStatus>>>;
  /** 显示查询错误。 */
  readonly setError: Dispatch<SetStateAction<string>>;
}

/**
 * 持续同步实例运行态与标题；多开页隐藏保活期间暂停定时器，切回前台时立即补查。
 * @param options 配置与提交接口。
 */
export function useInstancePolling({
  profiles,
  accounts,
  sized,
  initializing,
  active: pageActive = true,
  setStates,
  setError,
}: PollingOptions): void {
  const launching = useLaunchWorkload();
  /** syncedTitles 记录各窗口最近一次成功应用的 `pid\0title`，无变化时跳过重复 IPC 与 EnumWindows。 */
  const syncedTitles = useRef(new Map<string, string>());

  useEffect(() => {
    if (launching || !pageActive) {
      syncedTitles.current.clear();
      return;
    }
    let active = true;
    let pending = false;

    /** 并发核实管理器进程状态，仅在进程或目标标题变化时同步原生标题。 */
    async function refresh(): Promise<void> {
      if (pending || document.hidden) return;
      pending = true;
      const next: Record<string, InstanceStatus> = {};
      await Promise.all(
        profiles.map(async (profile, index) => {
          try {
            const queriedPid = sized.current[profile.id];
            const status = await invoke<InstanceStatus>('instance_status', { id: profile.id });
            if (!active) return;
            if (
              sized.current[profile.id] !== queriedPid ||
              (!status.running && initializing.current.has(profile.id))
            ) {
              return;
            }
            next[profile.id] = status;
            if (status.running) {
              if (status.recovered && status.pid !== null) sized.current[profile.id] = status.pid;
              await syncPolledWindowTitle(
                syncedTitles.current,
                profile,
                index,
                accounts,
                status.pid,
                () => active,
              );
            } else {
              syncedTitles.current.delete(profile.id);
              if (!initializing.current.has(profile.id)) {
                delete sized.current[profile.id];
                clearLaunchedWindowOwner(profile.id);
              }
            }
          } catch (reason) {
            if (active) setError(`无法确认游戏窗口状态：${String(reason)}`);
          }
        }),
      );
      if (active) {
        setStates((previous) => {
          const current: Record<string, InstanceStatus> = {};
          for (const profile of profiles) {
            const status = next[profile.id] ?? previous[profile.id];
            if (status) current[profile.id] = status;
          }
          return reuseSnapshot(previous, current);
        });
      }
      pending = false;
    }

    const stopPoller = startVisibilityPoller(() => void refresh(), 3000);
    return () => {
      active = false;
      stopPoller();
    };
  }, [profiles, accounts, sized, initializing, pageActive, setStates, setError, launching]);
}
