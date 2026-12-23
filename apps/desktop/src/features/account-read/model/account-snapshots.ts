/** @file 按角色身份恢复、替换和移除会话快照，并处理主玩号优先排序与聚焦规则。 */
import type { AccountIdentityLike } from '../../../shared/identity/account-key';
import { resolveSnapshotAccountKey } from '../../../shared/identity/account-key';
import type { AccountSnapshot } from '../../../shared/types/account-types';
import type { ArchiveRecord } from './archive-model';
import { accountKey } from './archive-model';

/** 会话快照以进程编号索引；负编号只标识从本地恢复的档案。 */
export type AccountSnapshots = Record<number, AccountSnapshot>;

/** 单轮批量读取中单个成功角色的快照条目。 */
export interface BatchReadSuccess {
  /** 成功读取的游戏进程编号。 */
  readonly pid: number;
  /** 本次读取返回的角色快照。 */
  readonly snapshot: AccountSnapshot;
}

/** 批量读取结束后计算目标聚焦角色所需的纯上下文。 */
export interface BatchFocusInput {
  /** 本轮批量读取按成功顺序收集的结果列表。 */
  readonly batchResults: readonly BatchReadSuccess[];
  /** 本轮首个成功的进程编号，无成功项时为空。 */
  readonly firstSuccess: number | null;
  /** 当前持久化的主玩号稳定身份键，未设置时为空。 */
  readonly primaryAccountKey: string | null;
  /** 批量读取前的当前激活角色内部编号。 */
  readonly activePid: number | null;
  /** 批量读取前的当前激活角色稳定身份键。 */
  readonly activeAccountKey: string | null;
  /** 用户是否已手动切换过当前查看角色。 */
  readonly hasManualSelection: boolean;
}

/**
 * 从历史中恢复每个角色的最新保存记录，不覆盖会话中已有的角色。
 * @param current 当前会话的快照，函数不会修改该对象。
 * @param records 已加载的本地历史，按保存时间判断每个角色的最新记录。
 * @returns 包含恢复角色的新快照集合，负编号不会占用已有条目。
 */
export function restoreAccountSnapshots(
  current: AccountSnapshots,
  records: ArchiveRecord[],
): AccountSnapshots {
  /** latest 保留每个角色的最新档案；先后顺序延续原有按保存时间排序的规则。 */
  const latest = new Map<string, AccountSnapshot>();
  [...records]
    .sort((left, right) => left.savedAt.localeCompare(right.savedAt))
    .forEach((record) => latest.set(record.accountKey, record.snapshot));
  /** next 接收恢复结果；known 一次收集已有身份，避免为每个档案重新扫描会话。 */
  const next = { ...current };
  const known = new Set(Object.values(current).map(accountKey));
  /** id 是恢复档案使用的内部编号，与真实游戏进程编号分开。 */
  let id = -1;
  for (const [key, snapshot] of latest) {
    if (known.has(key)) continue;
    while (Object.hasOwn(next, id)) id -= 1;
    next[id] = snapshot;
    known.add(key);
    id -= 1;
  }
  return next;
}

/**
 * 以成功读取的快照替换同一角色的旧条目，缺失身份时仅更新指定进程。
 * @param current 当前会话快照。
 * @param pid 本次成功读取的进程编号。
 * @param snapshot 新的原始读取结果。
 * @returns 去除同角色旧条目后的新集合，其他角色保持不变。
 */
export function replaceAccountSnapshot(
  current: AccountSnapshots,
  pid: number,
  snapshot: AccountSnapshot,
): AccountSnapshots {
  /** key 在本次替换中只计算一次；为空时不得合并身份不明的账号。 */
  const key = accountKey(snapshot);
  return {
    ...Object.fromEntries(
      Object.entries(current).filter(
        ([id, item]) => Number(id) === pid || !key || accountKey(item) !== key,
      ),
    ),
    [pid]: snapshot,
  };
}

/**
 * 从会话中移除已确认删除的角色及其重复条目。
 * @param current 提交删除后最新的会话快照。
 * @param pid 用户选中的内部编号。
 * @param key 删除提交前确认的角色身份；缺失时只移除指定编号。
 * @returns 移除目标角色后的新集合。
 */
export function removeAccountSnapshots(
  current: AccountSnapshots,
  pid: number,
  key: string | null,
): AccountSnapshots {
  return Object.fromEntries(
    Object.entries(current).filter(
      ([id, item]) => Number(id) !== pid && (!key || accountKey(item) !== key),
    ),
  );
}

/**
 * 选择最近读取的角色；缺失或非法读取时间按零处理，同时间保持原有顺序。
 * @param snapshots 当前会话的全部可用快照。
 * @returns 最近读取的内部编号；没有快照时返回空值。
 */
export function latestSnapshotPid(snapshots: AccountSnapshots): number | null {
  /** latest 是当前最近的编号，latestTime 是对应的读取时间。 */
  let latest: number | null = null;
  let latestTime = 0;
  for (const [pid, snapshot] of Object.entries(snapshots)) {
    /** time 沿用原有未知时间口径，负时间戳仍作为合法读取时间比较。 */
    const time = Date.parse(snapshot.captured_at ?? '') || 0;
    if (latest === null || time > latestTime) {
      latest = Number(pid);
      latestTime = time;
    }
  }
  return latest;
}

/**
 * 优先选择已设为主玩号的角色编号；未设置主玩号或当前快照中不存在该角色时回退最近读取角色。
 * @param snapshots 当前会话的全部可用快照。
 * @param primaryAccountKey 本机设置的主玩号稳定身份键（`server_id:short_id`）。
 * @returns 优先选中的内部编号；无任何快照时返回空值。
 */
export function preferredSnapshotPid(
  snapshots: AccountSnapshots,
  primaryAccountKey?: string | null,
): number | null {
  if (primaryAccountKey) {
    for (const [pid, snapshot] of Object.entries(snapshots)) {
      if (accountKey(snapshot) === primaryAccountKey) return Number(pid);
    }
  }
  return latestSnapshotPid(snapshots);
}

/**
 * 将快照条目按「主玩号置顶第一位，其余角色严格保持原有顺序」排序，不修改输入映射。
 * @param snapshots 按内部编号索引的角色快照集合。
 * @param primaryAccountKey 本机设置的主玩号稳定身份键。
 * @returns 排序后的 `[pid, snapshot]` 条目数组。
 */
export function sortSnapshotEntries<T extends AccountIdentityLike>(
  snapshots: Record<number, T>,
  primaryAccountKey?: string | null,
): [string, T][] {
  /** entries 保留原映射的枚举顺序，未设主玩号时直接返回。 */
  const entries = Object.entries(snapshots);
  if (!primaryAccountKey) return entries;
  /** primary 收集主玩号条目，rest 保留非主玩号原有顺序。 */
  const primary: [string, T][] = [];
  const rest: [string, T][] = [];
  for (const entry of entries) {
    if (resolveSnapshotAccountKey(entry[1]) === primaryAccountKey) primary.push(entry);
    else rest.push(entry);
  }
  return [...primary, ...rest];
}

/**
 * 计算批量读取结束后的目标聚焦角色编号：优先聚焦主玩号，但绝不抢走用户已手动切去的小号焦点。
 * @param input 本轮成功读取结果、主玩号配置与用户当前手动选择上下文。
 * @returns 需要切换到的进程编号；返回 null 表示维持当前查看角色不变。
 */
export function resolveBatchFocusPid(input: BatchFocusInput): number | null {
  const {
    batchResults,
    firstSuccess,
    primaryAccountKey,
    activePid,
    activeAccountKey,
    hasManualSelection,
  } = input;
  if (firstSuccess === null) return null;
  if (hasManualSelection && activePid !== null) {
    /** 若用户手动选中的角色本轮被重读成功，则原地跟随其新进程编号。 */
    const activeRefresh = batchResults.find(
      (item) =>
        (activeAccountKey !== null &&
          resolveSnapshotAccountKey(item.snapshot) === activeAccountKey) ||
        item.pid === activePid,
    );
    if (activeRefresh) return activeRefresh.pid;
    /** 用户已手动切到非主玩小号且本轮未重读该小号时，保留当前查看焦点，不强制切回主玩号。 */
    if (primaryAccountKey && activeAccountKey !== primaryAccountKey) return null;
  }
  if (primaryAccountKey) {
    /** 未手动切走或首次批量读取时，若本轮包含主玩号则优先聚焦主玩号。 */
    const primaryHit = batchResults.find(
      (item) => resolveSnapshotAccountKey(item.snapshot) === primaryAccountKey,
    );
    if (primaryHit) return primaryHit.pid;
  }
  return firstSuccess;
}
