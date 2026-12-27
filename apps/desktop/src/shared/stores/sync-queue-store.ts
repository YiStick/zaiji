/** @file 8 域只读采集队列全局真源与按域局部快照无损合并器（含时间戳与分域诚实 errors 合并）。 */
import { useSyncExternalStore } from 'react';
import type { SyncScopeId } from '@zaiji/game-assets';
import { EIGHT_SYNC_SCOPES } from '@zaiji/game-assets';
import {
  LEGACY_V1_KEYS_BY_SCOPE,
  SCOPE_ERROR_KEYS,
  SNAPSHOT_KEYS_BY_SCOPE,
} from '../model/snapshot-scopes';

/** 8 大数据域各自管辖的快照顶层字段名映射（引用单一真源）。 */
export const SCOPE_SNAPSHOT_FIELDS: Readonly<Record<SyncScopeId, readonly string[]>> =
  SNAPSHOT_KEYS_BY_SCOPE;

/** 采集队列全局状态契约。 */
export interface SyncQueueState {
  readonly status: 'idle' | 'syncing' | 'error';
  readonly activeScopes: readonly SyncScopeId[];
  readonly lastSyncedAt: string | null;
  readonly errorMessage: string | null;
}

const DEFAULT_SYNC_QUEUE: SyncQueueState = {
  status: 'idle',
  activeScopes: EIGHT_SYNC_SCOPES.map((item) => item.id),
  lastSyncedAt: null,
  errorMessage: null,
};

let syncState: SyncQueueState = DEFAULT_SYNC_QUEUE;
const syncListeners = new Set<() => void>();

/** 局部合并期间严禁被缺省或空值意外抹除的核心角色身份键。 */
const PROTECTED_IDENTITY_KEYS = new Set(['server_id', 'short_id', 'name']);

function isNonEmptyIdentity(val: unknown): boolean {
  return val !== undefined && val !== null && String(val).trim() !== '';
}
function isErrorDict(val: unknown): val is Record<string, string> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

/** 更新全局 8 域采集队列运行态。 */
export function updateSyncQueueState(patch: Partial<SyncQueueState>): void {
  syncState = { ...syncState, ...patch };
  for (const fn of syncListeners) fn();
}

function subscribeSyncQueue(listener: () => void): () => void {
  syncListeners.add(listener);
  return () => syncListeners.delete(listener);
}

/** 在组件中订阅 8 域读取队列状态。 */
export function useSyncQueueStore(): SyncQueueState {
  return useSyncExternalStore(
    subscribeSyncQueue,
    () => syncState,
    () => DEFAULT_SYNC_QUEUE,
  );
}

/**
 * 将局部采集返回的新数据按勾选的 `scopes` 增量合并入已有角色快照：
 * 同步更新 `captured_at` 与本次勾选域的 `errors`（成功读取则清除旧错误、失败则写入新错误，未勾选域原样保留）。
 * @param previous 原有完整角色快照对象。
 * @param incoming 本次局部采集返回的快照对象。
 * @param scopes 本次实际执行的域标识列表（为空或覆盖满 8 域时直接采用新快照）。
 * @returns 合并后的新快照副本。
 */
export function mergeScopedPlayerSnapshot<T extends Record<string, unknown>>(
  previous: T | null,
  incoming: T,
  scopes?: readonly SyncScopeId[] | null,
): T {
  const uniqueScopes = scopes ? [...new Set(scopes)] : [];
  if (!previous || uniqueScopes.length === 0 || uniqueScopes.length >= EIGHT_SYNC_SCOPES.length) {
    return { ...incoming };
  }
  const merged: Record<string, unknown> = { ...previous };
  for (const scope of uniqueScopes) {
    for (const key of SNAPSHOT_KEYS_BY_SCOPE[scope] ?? []) {
      if (PROTECTED_IDENTITY_KEYS.has(key) && isNonEmptyIdentity(previous[key])) {
        if (Object.hasOwn(incoming, key) && isNonEmptyIdentity(incoming[key])) {
          merged[key] = incoming[key];
        }
      } else if (Object.hasOwn(incoming, key)) {
        merged[key] = incoming[key];
      } else {
        delete merged[key];
      }
    }
    for (const legacyKey of LEGACY_V1_KEYS_BY_SCOPE[scope] ?? []) {
      if (Object.hasOwn(incoming, legacyKey)) {
        merged[legacyKey] = incoming[legacyKey];
      } else {
        delete merged[legacyKey];
      }
    }
  }
  if (typeof incoming.captured_at === 'string' && incoming.captured_at.trim().length > 0) {
    merged.captured_at = incoming.captured_at;
  }
  if (Object.hasOwn(incoming, 'updatedAt')) {
    merged.updatedAt = incoming.updatedAt;
  }

  const prevErrors = isErrorDict(previous.errors) ? previous.errors : null;
  const incomingErrors = isErrorDict(incoming.errors) ? incoming.errors : null;
  if (prevErrors || incomingErrors) {
    const nextErrors: Record<string, string> = prevErrors ? { ...prevErrors } : {};
    for (const scope of uniqueScopes) {
      for (const errKey of SCOPE_ERROR_KEYS[scope] ?? []) {
        delete nextErrors[errKey];
        const freshErr = incomingErrors?.[errKey];
        if (typeof freshErr === 'string' && freshErr.length > 0) {
          nextErrors[errKey] = freshErr;
        }
      }
    }
    merged.errors = Object.keys(nextErrors).length > 0 ? nextErrors : undefined;
  }
  return merged as T;
}
