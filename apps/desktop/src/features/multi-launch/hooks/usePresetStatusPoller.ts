/** @file 跨方案窗口运行态定时轮询与标题同步 Hook，在页面隐藏或忙碌时自动暂停。 */
import { invoke } from '@tauri-apps/api/core';
import { useEffect, useRef, type Dispatch, type SetStateAction } from 'react';
import type { MultiAccount } from '../model/multi-account-types';
import { reuseSnapshot } from '../model/snapshot-equality';
import type { InstanceStatus } from '../model/window-types';
import {
  clearLaunchedWindowOwner,
  syncPolledWindowTitle,
  type PolledPresetProfile,
} from '../services/launched-preset-titles';
import { startVisibilityPoller } from '../services/visibility-poller';

export type { PolledPresetProfile };

/** 跨方案运行态轮询 Hook 的输入契约。 */
interface UsePresetStatusPollerOptions {
  /** 跨方案去重后的窗口配置列表。 */
  readonly profiles: readonly PolledPresetProfile[];
  /** 已加载的共享账号档案，用于计算自动标题。 */
  readonly accounts: readonly MultiAccount[];
  /** 存在活跃启动或批量任务时暂停轮询。 */
  readonly paused: boolean;
  /** 状态快照更新函数。 */
  readonly setStates: Dispatch<SetStateAction<Record<string, InstanceStatus>>>;
}

/**
 * 定时并发轮询全部方案涉及的窗口运行态，并经单一权威标题仲裁源按需同步原生窗口标题。
 * @param options 轮询目标、账号档案、暂停条件与状态更新回调。
 */
export function usePresetStatusPoller({
  profiles,
  accounts,
  paused,
  setStates,
}: UsePresetStatusPollerOptions): void {
  /** syncedTitles 记录各窗口最近一次成功应用的 `pid\0title`，无变化时跳过重复同步。 */
  const syncedTitles = useRef(new Map<string, string>());

  useEffect(() => {
    if (paused || profiles.length === 0) {
      syncedTitles.current.clear();
      return;
    }
    let active = true;
    let pending = false;

    /** 执行单轮并发状态探测与标题同步。 */
    async function poll(): Promise<void> {
      if (pending || document.hidden) return;
      pending = true;
      try {
        const next: Record<string, InstanceStatus> = {};
        const failedIds = new Set<string>();
        await Promise.all(
          profiles.map(async ({ profile, index }) => {
            try {
              const status = await invoke<InstanceStatus>('instance_status', { id: profile.id });
              if (!active) return;
              next[profile.id] = status;
              if (status.running) {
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
                clearLaunchedWindowOwner(profile.id);
              }
            } catch {
              failedIds.add(profile.id);
            }
          }),
        );
        if (active) {
          setStates((previous) => {
            const merged: Record<string, InstanceStatus> = { ...next };
            for (const id of failedIds) {
              if (Object.hasOwn(previous, id)) merged[id] = previous[id];
            }
            return reuseSnapshot(previous, merged);
          });
        }
      } finally {
        pending = false;
      }
    }

    const stopPoller = startVisibilityPoller(() => void poll(), 3000);
    return () => {
      active = false;
      stopPoller();
    };
  }, [profiles, accounts, paused, setStates]);
}
