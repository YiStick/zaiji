/** @file 跨方案窗口运行态定时轮询与标题同步 Hook，在页面隐藏或忙碌时自动暂停。 */
import { invoke } from '@tauri-apps/api/core';
import { useEffect, useRef, type Dispatch, type SetStateAction } from 'react';
import type { MultiAccount } from '../model/multi-account-types';
import { reuseSnapshot } from '../model/snapshot-equality';
import type { InstanceStatus, WindowProfile } from '../model/window-types';
import {
  clearLaunchedWindowOwner,
  resolveRunningWindowTitle,
} from '../services/launched-preset-titles';
import { startVisibilityPoller } from '../services/visibility-poller';

/** 去重后的窗口轮询目标项。 */
export interface PolledPresetProfile {
  /** 窗口配置对象。 */
  readonly profile: WindowProfile;
  /** 窗口在其所属方案中的展示序号。 */
  readonly index: number;
}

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
 * 定时并发轮询全部方案涉及的窗口运行态，并仅在进程或标题变化时同步原生窗口标题。
 * @param options 轮询目标、账号档案、暂停条件与状态更新回调。
 * @returns 无返回值。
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
    if (paused || profiles.length === 0) return;
    /** active 阻止卸载后写入过期状态；pending 阻止上一轮未完时重入。 */
    let active = true;
    let pending = false;

    /** 执行单轮并发状态探测与标题同步。@returns 单轮轮询任务。 */
    async function poll(): Promise<void> {
      if (pending || document.hidden) return;
      pending = true;
      try {
        /** next 汇总本轮成功读取的窗口状态；failedIds 记录瞬时异常窗口以保留其上次已知状态。 */
        const next: Record<string, InstanceStatus> = {};
        const failedIds = new Set<string>();
        const accountList = [...accounts];
        await Promise.all(
          profiles.map(async ({ profile, index }) => {
            try {
              const status = await invoke<InstanceStatus>('instance_status', { id: profile.id });
              if (!active) return;
              next[profile.id] = status;
              if (status.running) {
                const title = resolveRunningWindowTitle(profile, index, accountList, status.pid);
                const token = `${status.pid ?? ''}\0${title}`;
                if (syncedTitles.current.get(profile.id) !== token) {
                  const applied = await invoke<unknown>('set_instance_title', {
                    id: profile.id,
                    title,
                  });
                  if (applied !== false) syncedTitles.current.set(profile.id, token);
                }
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
              if (Object.hasOwn(previous, id)) {
                merged[id] = previous[id];
              }
            }
            return reuseSnapshot(previous, merged);
          });
        }
      } finally {
        pending = false;
      }
    }

    /** stopPoller 在依赖变更或卸载时停止定时与可见性监听。 */
    const stopPoller = startVisibilityPoller(() => void poll(), 3000);
    return () => {
      active = false;
      stopPoller();
    };
  }, [profiles, accounts, paused, setStates]);
}
