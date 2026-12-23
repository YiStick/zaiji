/** @file 管理客户端检测、勾选及批量读取进度，组合独立的账号快照管理。 */
import { useCallback, useMemo, useRef, useState } from 'react';
import type {
  AccountSnapshot,
  ClientStatus,
  GameClient,
} from '../../../shared/types/account-types';
import type { BatchReadSuccess } from '../model/account-snapshots';
import type { BatchProgress } from '../model/read-batch';
import { describeAccountReaderError, desktopAccountReader } from '../services/account-reader';
import type { AccountReader } from '../services/account-reader';
import { useAccountSnapshots } from './useAccountSnapshots';
import { useArchives } from './useArchives';

/**
 * 组合原生读取流程、本地档案和角色快照，稳定暴露操作回调以减少无关页面重渲染。
 * @param reader 当前读取来源，正式客户端默认使用原生桥接。
 * @returns 客户端勾选、账号快照、读取状态与检测、读取、切换操作。
 */
export function useBatchAccounts(reader: AccountReader = desktopAccountReader) {
  /** archive 管理本机完整历史，读取错误与持久化错误分别报告。 */
  const archive = useArchives();
  /** clients/setClients 保存并刷新检测结果；selected/setSelected 保存并修改勾选。 */
  const [clients, setClients] = useState<GameClient[] | null>(null);
  const [selected, setSelected] = useState<number[]>([]);
  /** status/setStatus 保存并更新各进程状态；progress/setProgress 保存并更新整体进度。 */
  const [status, setStatus] = useState<Record<number, ClientStatus>>({});
  const [progress, setProgress] = useState<BatchProgress<AccountSnapshot> | null>(null);
  /** error 保存本轮失败提示；task 区分检测或读取，busy 表示任务尚未结束。 */
  const [error, setError] = useState('');
  const [task, setTask] = useState<'scan' | 'read' | null>(null);
  const busy = task !== null;
  /** running 同步阻止重复启动；batchSuccesses 暂存本轮成功角色供结束后决定聚焦。 */
  const running = useRef(false);
  const batchSuccesses = useRef<BatchReadSuccess[]>([]);
  /** storeSnapshot 接收读取结果；其余状态与操作透传给页面和顶栏切换器。 */
  const accountSnapshots = useAccountSnapshots(archive, busy);
  const { storeSnapshot, applyBatchFocus } = accountSnapshots;

  /**
   * 检测游戏进程并清空本轮勾选和进度，保留已读取快照。
   * @returns 检测结束的任务；失败时保留错误，允许再次检测。
   */
  const scan = useCallback(async (): Promise<void> => {
    if (running.current) return;
    running.current = true;
    setTask('scan');
    setProgress(null);
    setError('');
    try {
      /** found 是当前读取来源本次检测到的客户端。 */
      const found = await reader.detect();
      setClients(found);
      setSelected([]);
      setStatus({});
      setProgress(null);
    } catch (failure) {
      setError(describeAccountReaderError(failure, reader.mode));
    } finally {
      running.current = false;
      setTask(null);
    }
  }, [reader]);

  /** 勾选或取消一个游戏进程。 */
  const toggleClient = useCallback((pid: number): void => {
    setSelected((previous) =>
      previous.includes(pid) ? previous.filter((item) => item !== pid) : [...previous, pid],
    );
  }, []);

  /** 全选当前检测结果或清空勾选，不修改已读取的角色数据。 */
  const selectAll = useCallback(
    (checked: boolean): void => {
      setSelected(checked ? (clients ?? []).map((client) => client.pid) : []);
    },
    [clients],
  );

  /**
   * 更新本轮读取进度；单账号失败时保留其上次成功快照。
   * @param update 已隔离请求编号并去重的进度或单项结果。
   */
  const updateReadProgress = useCallback(
    (update: BatchProgress<AccountSnapshot>): void => {
      setProgress(update);
      if (update.currentPid != null) {
        const currentPid = update.currentPid;
        setStatus((previous) => ({ ...previous, [currentPid]: { state: 'reading' } }));
      } else if (update.pid != null) {
        const pid = update.pid;
        const result = update.result;
        if (result) {
          batchSuccesses.current.push({ pid, snapshot: result });
          storeSnapshot(pid, result, reader.mode === 'desktop');
          /** partial 表示某些分类读取失败，成功的分类仍可查看。 */
          const partial = Object.keys(result.errors ?? {}).length > 0;
          setStatus((previous) => ({
            ...previous,
            [pid]: { state: partial ? 'partial' : 'success' },
          }));
        } else {
          setStatus((previous) => ({
            ...previous,
            [pid]: { state: 'failed', error: update.error },
          }));
        }
      }
    },
    [reader.mode, storeSnapshot],
  );

  /**
   * 顺序读取所选进程，结束后按主玩号与不抢用户手动焦点原则决定当前角色。
   * @param pids 需要读取的游戏进程编号，空列表不启动任务。
   */
  const read = useCallback(
    async (pids: number[]): Promise<void> => {
      if (running.current || !pids.length) return;
      running.current = true;
      batchSuccesses.current = [];
      setTask('read');
      setError('');
      setStatus({});
      setProgress({ total: pids.length, completed: 0, failed: 0, currentPid: null });
      try {
        /** summary 统计本轮最终结果，实时进度已由 updateReadProgress 更新。 */
        const summary = await reader.read(pids, updateReadProgress);
        applyBatchFocus(batchSuccesses.current, summary.firstSuccess);
      } catch (failure) {
        setError(describeAccountReaderError(failure, reader.mode));
        /** 中断后清理正在读取的标记；已成功或失败的状态保持各自结果。 */
        setProgress((previous) => previous && { ...previous, currentPid: null });
        setStatus((previous) =>
          Object.fromEntries(
            Object.entries(previous).map(([pid, item]) => [
              pid,
              item.state === 'reading' ? { state: 'failed', error: '批量任务未完成' } : item,
            ]),
          ),
        );
      } finally {
        running.current = false;
        setTask(null);
      }
    },
    [reader, updateReadProgress, applyBatchFocus],
  );

  return useMemo(
    () => ({
      ...accountSnapshots,
      readMode: reader.mode,
      archive,
      clients,
      selected,
      toggleClient,
      selectAll,
      read,
      busy,
      task,
      error,
      status,
      progress,
      scan,
    }),
    [
      accountSnapshots,
      reader.mode,
      archive,
      clients,
      selected,
      toggleClient,
      selectAll,
      read,
      busy,
      task,
      error,
      status,
      progress,
      scan,
    ],
  );
}
