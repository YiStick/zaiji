/** @file 将角色完整快照保存到本机 IndexedDB：写前同构强校验，读时保留无法自愈坏档于存储层并显式隔离上报（零静默删档）。 */
import { getClientCategoryLogger } from '../../../shared/logging/client-logger';
import type { ArchiveRecord } from '../model/archive-model';
import { excessArchiveIds, validArchiveLimit } from '../model/archive-retention.ts';
import {
  downloadCorruptedArchivesBackup,
  exportCorruptedArchivesJson,
  filterValidArchivesForRetention,
  getCorruptedArchives,
  partitionLoadedArchives,
  subscribeCorruptedArchives,
  validateArchiveRecordForSave,
  type CorruptedArchiveEntry,
} from './archive-diagnostics';

export {
  downloadCorruptedArchivesBackup,
  exportCorruptedArchivesJson,
  getCorruptedArchives,
  subscribeCorruptedArchives,
  type CorruptedArchiveEntry,
};

/** 打开档案数据库并初始化记录表。 */
function openArchive(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    let blocked = false;
    const request = indexedDB.open('yys-helper-archives', 2);
    request.onupgradeneeded = () => {
      const db = request.result;
      const store = db.objectStoreNames.contains('snapshots')
        ? request.transaction?.objectStore('snapshots')
        : db.createObjectStore('snapshots', { keyPath: 'id' });
      if (store && !store.indexNames.contains('accountKey')) {
        store.createIndex('accountKey', 'accountKey');
      }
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

/** 在受控连接上开启并提交一次 IndexedDB 事务，确保任何异常路径必定关闭 `db` 连接。 */
async function runArchiveTransaction<T>(
  storeNames: string | string[],
  mode: IDBTransactionMode,
  execute: (tx: IDBTransaction, finish: (value: T) => void, fail: (error: unknown) => void) => void,
  abortFallbackMessage?: string,
): Promise<T> {
  const db = await openArchive();
  return new Promise<T>((resolve, reject) => {
    let closed = false;
    const closeDb = (): void => {
      if (!closed) {
        closed = true;
        db.close();
      }
    };
    let pendingValue: T | undefined;
    let hasValue = false;
    let customError: unknown;
    try {
      const tx = db.transaction(storeNames, mode);
      tx.oncomplete = () => {
        closeDb();
        if (customError !== undefined) reject(customError);
        else resolve(pendingValue as T);
      };
      tx.onabort = () => {
        closeDb();
        reject(
          customError ??
            tx.error ??
            (abortFallbackMessage ? new Error(abortFallbackMessage) : undefined),
        );
      };
      tx.onerror = () => {};
      execute(
        tx,
        (value) => {
          pendingValue = value;
          hasValue = true;
        },
        (err) => {
          customError = err;
          if (!hasValue) pendingValue = undefined;
        },
      );
    } catch (error) {
      closeDb();
      reject(error);
    }
  });
}

/** 读取所有已保存快照，对无法自愈的损坏记录原位保留在 IndexedDB 并记入诊断隔离列表（绝不静默删档）。 */
export async function loadArchives(): Promise<ArchiveRecord[]> {
  const rawList = await runArchiveTransaction<unknown[]>(
    'snapshots',
    'readonly',
    (tx, finish, fail) => {
      const req = tx.objectStore('snapshots').getAll();
      req.onsuccess = () => finish(Array.isArray(req.result) ? req.result : []);
      req.onerror = () => fail(req.error);
    },
  );
  return partitionLoadedArchives(rawList);
}

/** 写前执行与读盘同构的深度校验，拦截畸形快照落盘并按保留上限淘汰超额旧记录。 */
export function saveArchive(record: ArchiveRecord): Promise<string[]> {
  let cleanRecord: ArchiveRecord;
  try {
    cleanRecord = validateArchiveRecordForSave(record);
  } catch (err) {
    return Promise.reject(err instanceof Error ? err : new Error(String(err)));
  }
  return runArchiveTransaction<string[]>(
    ['snapshots', 'settings'],
    'readwrite',
    (tx, finish) => {
      const store = tx.objectStore('snapshots');
      const setting = tx.objectStore('settings').get('limit');
      setting.onsuccess = () => {
        const limit: unknown = setting.result ?? null;
        if (!validArchiveLimit(limit)) {
          tx.abort();
          return;
        }
        if (limit === null) {
          store.put(cleanRecord);
          finish([]);
          return;
        }
        const request = store.index('accountKey').getAll(cleanRecord.accountKey);
        request.onsuccess = () => {
          const existing = filterValidArchivesForRetention(request.result).filter(
            (item) => item.accountKey === cleanRecord.accountKey && item.id !== cleanRecord.id,
          );
          const removed = excessArchiveIds(existing, limit - 1);
          store.put(cleanRecord);
          removed.forEach((id) => store.delete(id));
          finish(removed);
        };
      };
    },
    '档案保存事务未完成',
  );
}

/** 读取已保存的每角色保留份数上限，旧数据库默认为不限。 */
export function loadArchiveLimit(): Promise<number | null> {
  return runArchiveTransaction<number | null>('settings', 'readonly', (tx, finish, fail) => {
    const request = tx.objectStore('settings').get('limit');
    request.onsuccess = () => {
      const value: unknown = request.result ?? null;
      if (validArchiveLimit(value)) finish(value);
      else fail(new Error('快照上限设置无效'));
    };
  });
}

/** 原子保存上限并删除超过上限的最早快照。 */
export async function configureArchiveLimit(limit: number | null): Promise<string[]> {
  if (!validArchiveLimit(limit)) throw new Error('快照上限必须是正整数');
  return runArchiveTransaction<string[]>(
    ['snapshots', 'settings'],
    'readwrite',
    (tx, finish) => {
      const store = tx.objectStore('snapshots');
      const request = store.getAll();
      request.onsuccess = () => {
        const removed = excessArchiveIds(filterValidArchivesForRetention(request.result), limit);
        removed.forEach((id) => store.delete(id));
        tx.objectStore('settings').put(limit, 'limit');
        finish(removed);
      };
    },
    '快照设置事务未完成',
  );
}

/** 原子删除指定的多条快照。 */
export async function deleteArchives(ids: string[]): Promise<void> {
  if (!ids.length) return;
  await runArchiveTransaction<void>('snapshots', 'readwrite', (tx, finish) => {
    const store = tx.objectStore('snapshots');
    ids.forEach((id) => store.delete(id));
    finish();
  });
}
