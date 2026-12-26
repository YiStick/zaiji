/** @file 管理会话快照、启动恢复、主玩号偏好、当前角色及历史查看，不依赖原生读取事件。 */
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  readPrimaryAccountKey,
  subscribePrimaryAccountKey,
  writePrimaryAccountKey,
} from '../../../shared/preferences/primary-account-store';
import type { AccountSnapshot } from '../../../shared/types/account-types';
import type { AccountSnapshots, BatchReadSuccess } from '../model/account-snapshots';
import {
  preferredSnapshotPid,
  removeAccountSnapshots,
  replaceAccountSnapshot,
  resolveBatchFocusPid,
  restoreAccountSnapshots,
} from '../model/account-snapshots';
import type { ArchiveRecord } from '../model/archive-model';
import { accountKey } from '../model/archive-model';

/** 快照管理仅依赖历史加载、保存和删除，不负责历史上限设置。 */
interface SnapshotArchive {
  readonly loaded: boolean;
  readonly records: ArchiveRecord[];
  readonly save: (snapshot: AccountSnapshot) => Promise<boolean | void>;
  readonly remove: (ids: string[]) => Promise<boolean>;
}

/** 指定角色正在查看的一次历史快照，不替换其最新读取结果。 */
interface HistoryView {
  /** 角色在会话中的内部编号。 */
  pid: number;
  /** 用户选择的完整历史快照。 */
  snapshot: AccountSnapshot;
}

/** 解析当前应展示的快照：优先匹配中的历史查看，其次回退当前角色最新快照。 */
function resolveActiveSnapshot(
  activePid: number | null,
  historyView: HistoryView | null,
  snapshots: AccountSnapshots,
): AccountSnapshot | null {
  if (activePid == null) return null;
  if (historyView?.pid === activePid) return historyView.snapshot;
  return snapshots[activePid] ?? null;
}

/**
 * 维护当前角色和会话快照，启动只恢复一次，读取期间不自动切换角色。
 * @param archive 本机历史的加载结果和持久化操作。
 * @param busy 是否正在检测或批量读取，用于延后默认角色选择。
 * @returns 快照、当前查看内容以及稳定引用的保存、删除、切换操作。
 */
export function useAccountSnapshots(archive: SnapshotArchive, busy: boolean) {
  const {
    loaded: archiveLoaded,
    records: archiveRecords,
    save: archiveSave,
    remove: archiveRemove,
  } = archive;
  /** primaryAccountKey 订阅本机主玩号稳定身份键，顶栏与数据档案页实时一致。 */
  const primaryAccountKey = useSyncExternalStore(
    subscribePrimaryAccountKey,
    readPrimaryAccountKey,
    () => null,
  );
  /** snapshots/setSnapshots 保存并更新会话快照，以内部编号索引。 */
  const [snapshots, setSnapshots] = useState<AccountSnapshots>({});
  /** activePid/setActivePid 保存并切换当前角色；空值表示尚未选定。 */
  const [activePid, setActivePid] = useState<number | null>(null);
  /** historyView/setHistoryView 保存并切换临时查看的历史，不覆盖最新档案。 */
  const [historyView, setHistoryView] = useState<HistoryView | null>(null);
  /** restored 防止后续保存或删除历史时重复恢复已处理的角色。 */
  const restored = useRef(false);
  /** manualSelection 记录用户是否已手动切换角色，避免批量读取强制抢回焦点。 */
  const manualSelection = useRef(false);
  /** activePidRef、activeKeyRef、primaryKeyRef 供异步批量读取结束时安全读取最新焦点状态。 */
  const activePidRef = useRef<number | null>(null);
  const activeKeyRef = useRef<string | null>(null);
  const primaryKeyRef = useRef<string | null>(primaryAccountKey);
  activePidRef.current = activePid;
  primaryKeyRef.current = primaryAccountKey;
  if (activePid != null && snapshots[activePid]) {
    activeKeyRef.current = accountKey(snapshots[activePid]);
  } else if (activePid == null) {
    activeKeyRef.current = null;
  }

  /** 历史加载完成后合并档案；并发读取到的会话快照优先保留。 */
  useEffect(() => {
    if (!archiveLoaded || restored.current) return;
    restored.current = true;
    setSnapshots((previous) => restoreAccountSnapshots(previous, archiveRecords));
  }, [archiveLoaded, archiveRecords]);

  /** 档案恢复或当前角色被删除后优先选中主玩号，无主玩号时回退最近读取角色。 */
  useEffect(() => {
    if (!archiveLoaded || busy || (activePid != null && snapshots[activePid])) return;
    /** next 优先命中主玩号，未设置或无快照时回退最近读取的内部编号。 */
    const next = preferredSnapshotPid(snapshots, primaryAccountKey);
    if (next == null) return;
    setActivePid((previous) => (previous != null && snapshots[previous] ? previous : next));
  }, [archiveLoaded, busy, activePid, snapshots, primaryAccountKey]);

  /** 显式设置或清空主玩号稳定身份键，仅接受 `server_id:short_id` 或 null。 */
  const setPrimaryAccount = useCallback((nextAccountKey: string | null): void => {
    writePrimaryAccountKey(nextAccountKey);
  }, []);

  /** 切换指定稳定身份键的主玩状态：已为主玩号时取消，否则全局唯一设为该角色。 */
  const togglePrimaryAccount = useCallback((targetAccountKey: string | null): void => {
    if (!targetAccountKey) return;
    const next = primaryKeyRef.current === targetAccountKey ? null : targetAccountKey;
    writePrimaryAccountKey(next);
  }, []);

  /**
   * 接收成功快照；正式读取异步保存历史，联调结果只更新本次会话。
   * @param pid 成功读取的游戏进程编号。
   * @param snapshot 原始读取快照，包含分类错误时仍保留可用数据。
   * @param saveHistory 是否归档本次读取。
   * @returns 无返回值，不把保存失败误报为游戏读取失败。
   */
  const storeSnapshot = useCallback(
    (pid: number, snapshot: AccountSnapshot, saveHistory = true): void => {
      setSnapshots((previous) => replaceAccountSnapshot(previous, pid, snapshot));
      if (saveHistory) void archiveSave(snapshot);
    },
    [archiveSave],
  );

  /**
   * 删除选中角色的全部历史，只有持久化成功后才移除会话数据。
   * @param pid 用户选中的角色内部编号。
   * @returns 删除成功时为真，失败时保留原有角色和历史查看状态。
   */
  const deleteAccount = useCallback(
    async (pid: number): Promise<boolean> => {
      /** key 为删除前确认的身份，ids 为该身份对应的全部历史编号。 */
      const key = snapshots[pid] ? accountKey(snapshots[pid]) : null;
      const ids = key
        ? archiveRecords.filter((record) => record.accountKey === key).map((record) => record.id)
        : [];
      if (!(await archiveRemove(ids))) return false;
      /** 主玩号的全部档案彻底删除后自动清空主玩号配置，随后由恢复效果回退最近读取角色。 */
      if (key && key === primaryKeyRef.current) writePrimaryAccountKey(null);
      setSnapshots((previous) => removeAccountSnapshots(previous, pid, key));
      setActivePid((previous) => {
        if (previous === pid) {
          manualSelection.current = false;
          return null;
        }
        if (
          key &&
          previous != null &&
          snapshots[previous] &&
          accountKey(snapshots[previous]) === key
        ) {
          manualSelection.current = false;
          return null;
        }
        return previous;
      });
      setHistoryView((previous) => (previous?.pid === pid ? null : previous));
      return true;
    },
    [snapshots, archiveRecords, archiveRemove],
  );

  /** 用户手动切换到选中角色的最新读取数据并退出历史查看。 */
  const selectLatest = useCallback((pid: number): void => {
    manualSelection.current = true;
    setHistoryView(null);
    setActivePid(pid);
  }, []);

  /** 批量读取完成后按主玩号与不抢手动焦点规则更新当前查看角色。 */
  const applyBatchFocus = useCallback(
    (batchResults: readonly BatchReadSuccess[], firstSuccess: number | null): void => {
      /** target 为纯规则计算出的目标进程编号，为空时保留当前查看角色。 */
      const target = resolveBatchFocusPid({
        batchResults,
        firstSuccess,
        primaryAccountKey: primaryKeyRef.current,
        activePid: activePidRef.current,
        activeAccountKey: activeKeyRef.current,
        hasManualSelection: manualSelection.current,
      });
      if (target === null) return;
      setHistoryView(null);
      setActivePid(target);
    },
    [],
  );

  /** 临时查看指定历史，不修改该角色的最新会话快照。 */
  const viewHistory = useCallback((pid: number, snapshot: AccountSnapshot): void => {
    manualSelection.current = true;
    setActivePid(pid);
    setHistoryView({ pid, snapshot });
  }, []);

  /** data 是当前实际展示的快照，无有效角色时保留空值。 */
  const data = resolveActiveSnapshot(activePid, historyView, snapshots);
  return useMemo(
    () => ({
      snapshots,
      activePid,
      historyView,
      data,
      primaryAccountKey,
      setPrimaryAccount,
      togglePrimaryAccount,
      storeSnapshot,
      deleteAccount,
      selectLatest,
      applyBatchFocus,
      viewHistory,
    }),
    [
      snapshots,
      activePid,
      historyView,
      data,
      primaryAccountKey,
      setPrimaryAccount,
      togglePrimaryAccount,
      storeSnapshot,
      deleteAccount,
      selectLatest,
      applyBatchFocus,
      viewHistory,
    ],
  );
}
