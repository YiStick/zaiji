/** @file 将角色完整快照保存到本机 IndexedDB，统一受控事务包装确保异常路径必定关闭 IDBDatabase 连接。 */
import { sanitizeStoredArchiveSnapshot } from '../../../shared/adapters/snapshot-schema-validator';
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

/**
 * 在受控连接上开启并提交一次 IndexedDB 事务；同步 `db.transaction(...)` 抛错、事务中止或完成时均确保关闭 `db` 连接。
 */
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
        if (customError !== undefined) {
          reject(customError);
        } else {
          resolve(pendingValue as T);
        }
      };
      tx.onabort = () => {
        closeDb();
        reject(
          customError ??
            tx.error ??
            (abortFallbackMessage ? new Error(abortFallbackMessage) : undefined),
        );
      };
      tx.onerror = () => {
        /* 事务中止时统一由 onabort 报告错误。 */
      };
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

/**
 * 读取所有已保存快照，自动跳过结构损坏的孤立记录以防渲染崩溃。
 * @returns 所有合规档案记录。
 */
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
  const valid: ArchiveRecord[] = [];
  for (const entry of rawList) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const rec = entry as Record<string, unknown>;
    if (
      typeof rec.id !== 'string' ||
      typeof rec.accountKey !== 'string' ||
      typeof rec.savedAt !== 'string'
    ) {
      continue;
    }
    const cleanSnap = sanitizeStoredArchiveSnapshot(rec.snapshot);
    if (!cleanSnap) continue;
    valid.push({
      id: rec.id,
      accountKey: rec.accountKey,
      savedAt: rec.savedAt,
      snapshot: cleanSnap,
    });
  }
  return valid;
}

/**
 * 将一条完整快照写入本机并按角色保留上限原子淘汰超额旧记录。
 * @param record 待保存的档案。
 * @returns 本次被淘汰的旧档案编号列表。
 */
export function saveArchive(record: ArchiveRecord): Promise<string[]> {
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
          store.put(record);
          finish([]);
          return;
        }
        const request = store.index('accountKey').getAll(record.accountKey);
        request.onsuccess = () => {
          const existing = (request.result as ArchiveRecord[]).filter(
            (item) => item.accountKey === record.accountKey && item.id !== record.id,
          );
          const removed = excessArchiveIds(existing, limit - 1);
          store.put(record);
          removed.forEach((id) => store.delete(id));
          finish(removed);
        };
      };
    },
    '档案保存事务未完成',
  );
}

/**
 * 读取已保存的上限，旧数据库默认为不限。
 * @returns 每角色保留份数或空值。
 */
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

/**
 * 原子保存上限，并删除超过上限的最早快照。
 * @param limit 每角色的最大份数，空值表示不限。
 * @returns 被删除的快照编号。
 */
export async function configureArchiveLimit(limit: number | null): Promise<string[]> {
  if (!validArchiveLimit(limit)) throw new Error('快照上限必须是正整数');
  return runArchiveTransaction<string[]>(
    ['snapshots', 'settings'],
    'readwrite',
    (tx, finish) => {
      const store = tx.objectStore('snapshots');
      const request = store.getAll();
      request.onsuccess = () => {
        const removed = excessArchiveIds(request.result as ArchiveRecord[], limit);
        removed.forEach((id) => store.delete(id));
        tx.objectStore('settings').put(limit, 'limit');
        finish(removed);
      };
    },
    '快照设置事务未完成',
  );
}

/**
 * 原子删除指定的多条快照。
 * @param ids 要删除的记录编号。
 */
export async function deleteArchives(ids: string[]): Promise<void> {
  if (!ids.length) return;
  await runArchiveTransaction<void>('snapshots', 'readwrite', (tx, finish) => {
    const store = tx.objectStore('snapshots');
    ids.forEach((id) => store.delete(id));
    finish();
  });
}
