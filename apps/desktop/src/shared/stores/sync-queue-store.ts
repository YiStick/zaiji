/** @file 8 域只读采集队列全局真源与按域局部快照无损合并器。 */
import { useSyncExternalStore } from 'react';
import type { SyncScopeId } from '@zaiji/game-assets';
import { EIGHT_SYNC_SCOPES } from '@zaiji/game-assets';

/** 8 大数据域各自管辖的快照顶层字段名映射。 */
export const SCOPE_SNAPSHOT_FIELDS: Readonly<Record<SyncScopeId, readonly string[]>> = {
  profile: ['player', 'roles', 'pvp', 'honor', 'collected_hero_ids'],
  resources: ['currencies', 'items', 'fragments'],
  shikigami: ['heroes', 'hunling'],
  souls: ['souls', 'equips'],
  presets: ['team_presets', 'soul_plans', 'soul_plan_groups'],
  realm: ['realm_cards', 'unclaimed_foster_reward', 'foster_records'],
  cosmetics: ['skins', 'frames', 'illustrations', 'courtyards'],
  activity: ['activity_calendar', 'monthly_fortune', 'daily_tasks'],
} as const;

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
 * 将局部采集返回的新数据按勾选的 `scopes` 增量合并入已有角色快照，未勾选域保持原值不动。
 * @param previous 原有完整角色快照对象。
 * @param incoming 本次局部采集返回的快照对象。
 * @param scopes 本次实际执行的域标识列表（为空或满 8 域时直接采用新快照）。
 * @returns 合并后的新快照副本。
 */
export function mergeScopedPlayerSnapshot<T extends Record<string, unknown>>(
  previous: T | null,
  incoming: T,
  scopes?: readonly SyncScopeId[] | null,
): T {
  if (!previous || !scopes || scopes.length === 0 || scopes.length >= EIGHT_SYNC_SCOPES.length) {
    return { ...incoming };
  }
  const merged: Record<string, unknown> = { ...previous };
  for (const scope of scopes) {
    const keys = SCOPE_SNAPSHOT_FIELDS[scope] ?? [];
    for (const key of keys) {
      if (Object.hasOwn(incoming, key)) {
        merged[key] = incoming[key];
      }
    }
  }
  if (Object.hasOwn(incoming, 'updatedAt')) {
    merged.updatedAt = incoming.updatedAt;
  }
  return merged as T;
}
