/** @file 管理本机角色读取历史以及保存和删除错误。 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { AccountSnapshot } from '../../../shared/types/account-types';
import type { ArchiveRecord } from '../model/archive-model';
import { accountKey } from '../model/archive-model';
import {
  configureArchiveLimit,
  deleteArchives,
  loadArchiveLimit,
  loadArchives,
  saveArchive,
} from '../services/archive-store';

/**
 * 加载并维护已持久化的读取记录；所有写操作回调引用保持稳定，减少下游重渲染。
 * @returns 历史记录、加载状态和修改方法。
 */
export function useArchives() {
  /** records 是本机快照，loaded 表示初次读取结束，error 为持久化失败提示。 */
  const [records, setRecords] = useState<ArchiveRecord[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  /** limit 是每个角色的保存上限；null 表示不限。 */
  const [limit, setLimit] = useState<number | null>(null);
  /** settingsReady 表示上限已从数据库成功读取。 */
  const [settingsReady, setSettingsReady] = useState(false);
  /** pending 表示仍在提交的快照数量，避免写入期间删除档案。 */
  const [pending, setPending] = useState(0);

  useEffect(() => {
    /** alive 防止组件卸载后更新状态。 */
    let alive = true;
    Promise.all([loadArchives(), loadArchiveLimit()])
      .then(([value, storedLimit]) => {
        if (!alive) return;
        setRecords((previous) => [
          ...value,
          ...previous.filter((item) => !value.some((saved) => saved.id === item.id)),
        ]);
        setLimit(storedLimit);
        setSettingsReady(true);
      })
      .catch((failure) => {
        if (alive) setError(`读取本地档案失败：${String(failure)}`);
      })
      .finally(() => {
        if (alive) setLoaded(true);
      });
    return () => {
      alive = false;
    };
  }, []);

  /**
   * 保存一次账号读取；无法确认角色身份或底层写库失败时诚实返回 `false` 并记录原因。
   * @param snapshot 读取结果。
   * @returns 保存成功时为 `true`，失败时为 `false`。
   */
  const save = useCallback(async (snapshot: AccountSnapshot): Promise<boolean> => {
    /** key 为经过确认的角色身份。 */
    const key = accountKey(snapshot);
    if (!key) {
      setError('角色编号或区服未读取，本次快照未保存到历史。');
      return false;
    }
    /** record 使用独立编号，避免相同读取时间覆盖历史。 */
    const record: ArchiveRecord = {
      id: crypto.randomUUID(),
      accountKey: key,
      savedAt: new Date().toISOString(),
      snapshot,
    };
    setPending((previous) => previous + 1);
    try {
      /** removed 是同一事务中因超限被淘汰的旧记录。 */
      const removed = await saveArchive(record);
      setRecords((previous) => [...previous.filter((item) => !removed.includes(item.id)), record]);
      setError('');
      return true;
    } catch (failure) {
      setError(`保存本地档案失败：${String(failure)}`);
      return false;
    } finally {
      setPending((previous) => previous - 1);
    }
  }, []);

  /**
   * 删除用户确认的历史记录。
   * @param ids 待删除的记录编号。
   * @returns 成功时为真，失败时为假。
   */
  const remove = useCallback(async (ids: string[]): Promise<boolean> => {
    try {
      await deleteArchives(ids);
      setRecords((previous) => previous.filter((record) => !ids.includes(record.id)));
      setError('');
      return true;
    } catch (failure) {
      setError(`删除本地档案失败：${String(failure)}`);
      return false;
    }
  }, []);

  /**
   * 保存上限并清理超额记录；失败不改变现有设置或快照。
   * @param next 每角色最大数量，空值表示不限。
   * @returns 成功时为真。
   */
  const changeLimit = useCallback(async (next: number | null): Promise<boolean> => {
    setPending((previous) => previous + 1);
    try {
      /** removed 是设置事务中实际删除的记录。 */
      const removed = await configureArchiveLimit(next);
      setRecords((previous) => previous.filter((record) => !removed.includes(record.id)));
      setLimit(next);
      setError('');
      return true;
    } catch (failure) {
      setError(`保存快照设置失败：${String(failure)}`);
      return false;
    } finally {
      setPending((previous) => previous - 1);
    }
  }, []);

  return useMemo(
    () => ({ records, loaded, error, pending, limit, settingsReady, changeLimit, save, remove }),
    [records, loaded, error, pending, limit, settingsReady, changeLimit, save, remove],
  );
}
