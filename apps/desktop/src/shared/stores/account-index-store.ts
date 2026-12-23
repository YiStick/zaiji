/** @file 多账号索引全局真源：维护当前检视角色键、主玩星标与轻量摘要列表。 */
import { useSyncExternalStore } from 'react';

/** 顶栏与跨页共享的单角色轻量索引项。 */
export interface AccountIndexSummary {
  readonly accountKey: string;
  readonly roleName: string;
  readonly serverName: string;
  readonly lastReadAt?: string | null;
}

/** 角色索引全局状态结构。 */
export interface AccountIndexState {
  readonly activeAccountKey: string | null;
  readonly starredAccountKey: string | null;
  readonly roles: readonly AccountIndexSummary[];
}

const DEFAULT_ACCOUNT_INDEX: AccountIndexState = {
  activeAccountKey: null,
  starredAccountKey: null,
  roles: [],
};

let currentIndex: AccountIndexState = DEFAULT_ACCOUNT_INDEX;
const indexListeners = new Set<() => void>();

/** 更新全局多账号索引状态。 */
export function updateAccountIndexState(patch: Partial<AccountIndexState>): void {
  currentIndex = { ...currentIndex, ...patch };
  for (const fn of indexListeners) fn();
}

/** 获取当前多账号索引只读快照。 */
export function getAccountIndexSnapshot(): AccountIndexState {
  return currentIndex;
}

function subscribeAccountIndex(listener: () => void): () => void {
  indexListeners.add(listener);
  return () => indexListeners.delete(listener);
}

/** 在组件中订阅全局多账号与主玩星标状态。 */
export function useAccountIndexStore(): AccountIndexState {
  return useSyncExternalStore(
    subscribeAccountIndex,
    () => currentIndex,
    () => DEFAULT_ACCOUNT_INDEX,
  );
}
