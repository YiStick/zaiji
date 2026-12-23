/** @file 客户端重负载与可见性全局真源：在多开拉起、御魂计算或窗口隐藏时自动静默氛围动效。 */
import { useEffect, useSyncExternalStore } from 'react';

/** 全局重负载状态快照。 */
export interface WorkloadState {
  readonly multiLaunching: boolean;
  readonly calculatingSouls: boolean;
  readonly windowHidden: boolean;
  /** 是否应立即暂停动态绘卷粒子、3D 帧循环与自动漫游弹窗。 */
  readonly pauseAmbientEffects: boolean;
}

const DEFAULT_WORKLOAD: WorkloadState = {
  multiLaunching: false,
  calculatingSouls: false,
  windowHidden: false,
  pauseAmbientEffects: false,
};

let workloadState: WorkloadState = DEFAULT_WORKLOAD;
const workloadListeners = new Set<() => void>();

/** 更新重负载标记并自动重算 `pauseAmbientEffects` 派生布尔值。 */
export function updateWorkloadState(
  patch: Partial<Pick<WorkloadState, 'multiLaunching' | 'calculatingSouls' | 'windowHidden'>>,
): void {
  const nextMulti = patch.multiLaunching ?? workloadState.multiLaunching;
  const nextCalc = patch.calculatingSouls ?? workloadState.calculatingSouls;
  const nextHidden = patch.windowHidden ?? workloadState.windowHidden;
  workloadState = {
    multiLaunching: nextMulti,
    calculatingSouls: nextCalc,
    windowHidden: nextHidden,
    pauseAmbientEffects: nextMulti || nextCalc || nextHidden,
  };
  for (const fn of workloadListeners) fn();
}

/** 获取当前重负载状态只读快照。 */
export function getWorkloadSnapshot(): WorkloadState {
  return workloadState;
}

function subscribeWorkload(listener: () => void): () => void {
  workloadListeners.add(listener);
  return () => workloadListeners.delete(listener);
}

/** 订阅全局重负载状态并自动关联 `document.visibilitychange` 后台休眠。 */
export function useWorkloadStore(): WorkloadState {
  const state = useSyncExternalStore(
    subscribeWorkload,
    () => workloadState,
    () => DEFAULT_WORKLOAD,
  );

  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    const onVisibility = (): void => {
      updateWorkloadState({ windowHidden: document.hidden });
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  return state;
}
