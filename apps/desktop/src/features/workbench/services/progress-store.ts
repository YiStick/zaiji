/** @file 将各角色手动清单保存到独立 IndexedDB，事务提交后才确认保存成功并在阻塞/同步异常时幂等关闭连接。 */
import { parseTaskProgress } from '../model/task-progress';
import type { TaskProgress } from '../model/task-progress';

/** 打开清单数据库；若已因 `onblocked` 提前拒绝，迟到触发的 `onsuccess` 立即关闭连接防句柄泄漏。 */
function openProgress(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    let settled = false;
    /** request 仅创建自己的角色表，不迁移或清除账号资产库。 */
    const request = indexedDB.open('zaiji-workbench', 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains('roles')) {
        request.result.createObjectStore('roles');
      }
    };
    request.onsuccess = () => {
      if (settled) {
        request.result.close();
        return;
      }
      settled = true;
      resolve(request.result);
    };
    request.onerror = () => {
      if (settled) return;
      settled = true;
      reject(request.error ?? new Error('任务记录数据库无法打开。'));
    };
    request.onblocked = () => {
      if (settled) return;
      settled = true;
      reject(new Error('任务记录数据库被其他窗口占用。'));
    };
  });
}

/** 执行单角色事务。@param key 稳定角色身份。@param progress 需要保存的记录，省略表示读取。@returns 原始读取值，失败不报告成功。 */
async function transact(key: string, progress?: TaskProgress): Promise<unknown> {
  if (!key.trim()) throw new Error('缺少角色身份，无法保存任务。');
  /** db 只在当前事务使用，任何完成、中止或同步构造异常均幂等关闭。 */
  const db = await openProgress();
  let closed = false;
  const closeDb = (): void => {
    if (!closed) {
      closed = true;
      db.close();
    }
  };
  db.onversionchange = closeDb;
  return new Promise((resolve, reject) => {
    try {
      /** transaction、store、request 仅访问指定角色，避免跨角色覆盖。 */
      const transaction = db.transaction('roles', progress ? 'readwrite' : 'readonly');
      const store = transaction.objectStore('roles');
      const request = progress ? store.put(progress, key) : store.get(key);
      transaction.oncomplete = () => {
        closeDb();
        resolve(request.result);
      };
      transaction.onabort = () => {
        closeDb();
        reject(transaction.error ?? request.error ?? new Error('任务记录事务失败。'));
      };
      transaction.onerror = () => {
        /* 不调用 preventDefault，交由事务自动进入 onabort 统一关闭连接并拒绝。 */
      };
    } catch (error) {
      closeDb();
      reject(error instanceof Error ? error : new Error(String(error)));
    }
  });
}

/** 恢复当前角色。@param key 稳定角色身份。@returns 已校验记录或首次使用的 null。 */
export async function loadTaskProgress(key: string): Promise<TaskProgress | null> {
  /** raw 的缺失和损坏分别处理，损坏记录不能用默认值覆盖。 */
  const raw = await transact(key);
  return raw === undefined ? null : parseTaskProgress(raw);
}

/** 保存当前角色。@param key 稳定角色身份。@param progress 完整清单。@returns 事务提交任务。 */
export async function saveTaskProgress(key: string, progress: TaskProgress): Promise<void> {
  await transact(key, parseTaskProgress(progress));
}
