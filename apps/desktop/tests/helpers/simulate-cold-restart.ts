/** @file 跨会话冷启动重启仿真基元：保留持久化磁盘态（IndexedDB / localStorage），彻底清空前后端内存易失态。 */
import { EIGHT_SYNC_SCOPES } from '@zaiji/game-assets';
import { updateSyncQueueState } from '../../src/shared/stores/sync-queue-store';

/** 模拟 Tauri 后端进程级纯内存易失状态（进程重启后必然归零，不能依赖热态残留）。 */
export interface SimulatedBackendVolatileState {
  /** `VerifiedPetCatalogState`：已通过 Ed25519 验签的模型 `(id -> sha256)` 内存白名单。 */
  verifiedPetHashes: Map<string, string>;
  /** `UpdaterState`：当前进程内存中的待重启安装标记与在途任务句柄。 */
  updaterPendingRestartVersion: string | null;
  /** `LaunchState`：当前进程持有的活跃游戏子进程内存映射。 */
  activeManagedPids: Set<number>;
  /** `LocationState`：前端/宿主内存缓存的已应用虚拟定位状态（重启后需经只读 status 探测恢复）。 */
  cachedLocationAppliedPids: Set<number>;
}

/** 创建全新的模拟后端冷启动内存态。 */
export function createFreshBackendVolatileState(): SimulatedBackendVolatileState {
  return {
    verifiedPetHashes: new Map<string, string>(),
    updaterPendingRestartVersion: null,
    activeManagedPids: new Set<number>(),
    cachedLocationAppliedPids: new Set<number>(),
  };
}

/** `simulateColdRestart` 可选回调与状态钩子。 */
export interface SimulateColdRestartOptions {
  /** 可选模拟后端进程内存容器，重启时原地清空全部易失集合。 */
  readonly backendState?: SimulatedBackendVolatileState;
  /** 业务模块自定义内存 Store 重置钩子（执行期间保持 `localStorage` 落盘快照可读，便于重水合）。 */
  readonly resetMemoryStores?: readonly (() => void | Promise<void>)[];
}

function hasUsableWebStorage(candidate: unknown): candidate is Storage {
  return (
    typeof candidate === 'object' &&
    candidate !== null &&
    typeof (candidate as Storage).getItem === 'function' &&
    typeof (candidate as Storage).setItem === 'function' &&
    typeof (candidate as Storage).clear === 'function'
  );
}

/**
 * 模拟用户彻底退出客户端并重新冷启动（Session 1 -> Cold Restart -> Session 2）：
 * 1. 完整保留 `localStorage` 与 `indexedDB` 已落盘原始键值快照（`try/finally` 异常安全还原，防钩子抛错丢数据或残留脏键）；
 * 2. 清空 `sessionStorage`、全局 8 域采集队列内存态与调用方注册的所有前端内存 Store；
 * 3. 清空模拟后端纯内存状态（如 `VerifiedPetCatalogState`、`UpdaterState`、`LaunchState`），逼出一切“热态能用、重启即坏”缺陷。
 */
export async function simulateColdRestart(
  options: SimulateColdRestartOptions = {},
): Promise<{ readonly preservedLocalStorageKeys: readonly string[] }> {
  const localRef = typeof localStorage !== 'undefined' ? localStorage : undefined;
  const sessionRef = typeof sessionStorage !== 'undefined' ? sessionStorage : undefined;
  const hasLocal = hasUsableWebStorage(localRef);
  const storageSnapshot = new Map<string, string>();

  if (hasLocal) {
    for (let idx = 0; idx < localRef.length; idx += 1) {
      const key = localRef.key(idx);
      if (key !== null) {
        const val = localRef.getItem(key);
        if (val !== null) storageSnapshot.set(key, val);
      }
    }
  }
  if (hasUsableWebStorage(sessionRef)) {
    sessionRef.clear();
  }

  try {
    updateSyncQueueState({
      status: 'idle',
      activeScopes: EIGHT_SYNC_SCOPES.map((item) => item.id),
      lastSyncedAt: null,
      errorMessage: null,
    });

    if (options.backendState) {
      options.backendState.verifiedPetHashes.clear();
      options.backendState.updaterPendingRestartVersion = null;
      options.backendState.activeManagedPids.clear();
      options.backendState.cachedLocationAppliedPids.clear();
    }

    for (const resetFn of options.resetMemoryStores ?? []) {
      await resetFn();
    }
  } finally {
    if (hasLocal) {
      localRef.clear();
      for (const [key, val] of storageSnapshot) {
        localRef.setItem(key, val);
      }
    }
  }

  return { preservedLocalStorageKeys: [...storageSnapshot.keys()].sort() };
}
