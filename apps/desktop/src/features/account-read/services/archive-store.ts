/** @file 将角色完整快照保存到本机 IndexedDB，并按角色识别归档。 */
import { getClientCategoryLogger } from '../../../shared/logging/client-logger';
import type { ArchiveRecord } from '../model/archive-model';
import { excessArchiveIds, validArchiveLimit } from '../model/archive-retention.ts';

/**
 * 打开档案数据库并初始化记录表。
 * @returns 打开的数据库连接。
 */
function openArchive(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    let blocked = false;
    /** request 为数据库打开请求。 */
    const request = indexedDB.open('yys-helper-archives', 2);
    request.onupgradeneeded = () => {
      /** db 是正在升级的数据库，旧快照表继续保留。 */
      const db = request.result;
      /** store 是原有或新建的快照表，按角色建立索引用于限制读取范围。 */
      const store = db.objectStoreNames.contains('snapshots')
        ? request.transaction?.objectStore('snapshots')
        : db.createObjectStore('snapshots', { keyPath: 'id' });
      if (store && !store.indexNames.contains('accountKey'))
        store.createIndex('accountKey', 'accountKey');
      if (!db.objectStoreNames.contains('settings')) db.createObjectStore('settings');
    };
    request.onsuccess = () => {
      if (blocked) {
        request.result.close();
        return;
      }
      resolve(request.result);
    };
    request.onerror = () => {
      getClientCategoryLogger('storage').captureError(request.error, '打开本地快照档案库失败');
      reject(request.error);
    };
    request.onblocked = () => {
      blocked = true;
      getClientCategoryLogger('storage').warn('本地快照档案库打开受阻：被其他窗口占用');
      reject(new Error('档案数据库被其他窗口占用'));
    };
  });
}

/**
 * 执行一次数据库事务，事务提交后才报告成功。
 * @param mode 事务的读写模式。
 * @param operation 对记录表执行的操作。
 * @returns 操作结果。
 */
async function transact<T>(
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openArchive();
  return new Promise((resolve, reject) => {
    try {
      const transaction = db.transaction('snapshots', mode);
      const request = operation(transaction.objectStore('snapshots'));
      transaction.oncomplete = () => (db.close(), resolve(request.result));
      transaction.onabort = () => (db.close(), reject(transaction.error ?? request.error));
      transaction.onerror = () => {};
    } catch (error) {
      db.close();
      reject(error);
    }
  });
}

/**
 * 读取所有已保存快照。
 * @returns 所有档案记录。
 */
export function loadArchives(): Promise<ArchiveRecord[]> {
  return transact('readonly', (store) => store.getAll());
}

/**
 * 将一条完整快照写入本机。
 * @param record 待保存的档案。
 * @returns 写入完成后的任务。
 */
export async function saveArchive(record: ArchiveRecord): Promise<string[]> {
  /** db 和事务确保新增及过期删除同时提交，避免保存失败时丢失旧快照。 */
  const db = await openArchive();
  return new Promise((resolve, reject) => {
    /** transaction、store、setting 为快照和设置共享的读写事务。 */
    const transaction = db.transaction(['snapshots', 'settings'], 'readwrite');
    const store = transaction.objectStore('snapshots');
    const setting = transaction.objectStore('settings').get('limit');
    /** removed 只记录本次事务实际淘汰的旧快照，提交成功后再通知界面移除。 */
    let removed: string[] = [];
    setting.onsuccess = () => {
      /** limit 为空表示默认不限；非法设置会中止事务。 */
      const limit: unknown = setting.result ?? null;
      if (!validArchiveLimit(limit)) {
        transaction.abort();
        return;
      }
      if (limit === null) {
        store.put(record);
        return;
      }
      /** request 读取已有记录；新增与淘汰属于同一事务。 */
      const request = store.index('accountKey').getAll(record.accountKey);
      request.onsuccess = () => {
        /** existing 为该角色旧快照，新增快照始终保留。 */
        const existing = (request.result as ArchiveRecord[]).filter(
          (item) => item.accountKey === record.accountKey && item.id !== record.id,
        );
        removed = excessArchiveIds(existing, limit - 1);
        store.put(record);
        removed.forEach((id) => store.delete(id));
      };
    };
    transaction.oncomplete = () => {
      db.close();
      resolve(removed);
    };
    transaction.onabort = () => {
      db.close();
      reject(transaction.error ?? new Error('档案保存事务未完成'));
    };
    transaction.onerror = () => {
      /* 中止时统一报告错误。 */
    };
  });
}

/**
 * 读取已保存的上限，旧数据库默认为不限。
 * @returns 每角色保留份数或空值。
 */
export async function loadArchiveLimit(): Promise<number | null> {
  /** db 是设置库连接。 */
  const db = await openArchive();
  return new Promise((resolve, reject) => {
    /** transaction 和 request 用于读取唯一设置项。 */
    const transaction = db.transaction('settings', 'readonly');
    const request = transaction.objectStore('settings').get('limit');
    transaction.oncomplete = () => {
      db.close();
      /** value 是原始设置，缺省表示不限。 */
      const value: unknown = request.result ?? null;
      if (validArchiveLimit(value)) resolve(value);
      else reject(new Error('快照上限设置无效'));
    };
    transaction.onabort = () => {
      db.close();
      reject(transaction.error);
    };
  });
}

/**
 * 原子保存上限，并删除超过上限的最早快照。
 * @param limit 每角色的最大份数，空值表示不限。
 * @returns 被删除的快照编号。
 */
export async function configureArchiveLimit(limit: number | null): Promise<string[]> {
  if (!validArchiveLimit(limit)) throw new Error('快照上限必须是正整数');
  /** db 连接同一数据库；事务保证设置和清理一起成功或失败。 */
  const db = await openArchive();
  return new Promise((resolve, reject) => {
    /** transaction、store 和 request 用于读取并更新本地档案。 */
    const transaction = db.transaction(['snapshots', 'settings'], 'readwrite');
    const store = transaction.objectStore('snapshots');
    const request = store.getAll();
    /** removed 保存按新上限淘汰的记录编号，事务失败时不改变界面中的快照。 */
    let removed: string[] = [];
    request.onsuccess = () => {
      removed = excessArchiveIds(request.result as ArchiveRecord[], limit);
      removed.forEach((id) => store.delete(id));
      transaction.objectStore('settings').put(limit, 'limit');
    };
    transaction.oncomplete = () => {
      db.close();
      resolve(removed);
    };
    transaction.onabort = () => {
      db.close();
      reject(transaction.error ?? new Error('快照设置事务未完成'));
    };
    transaction.onerror = () => {
      /* 中止时统一报告错误。 */
    };
  });
}

/**
 * 原子删除指定的多条快照。
 * @param ids 要删除的记录编号。
 * @returns 删除完成后的任务。
 */
export async function deleteArchives(ids: string[]): Promise<void> {
  if (!ids.length) return;
  await transact('readwrite', (store) => {
    ids.slice(0, -1).forEach((id) => store.delete(id));
    return store.delete(ids[ids.length - 1]);
  });
}
