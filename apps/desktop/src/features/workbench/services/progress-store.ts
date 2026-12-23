/** @file 将各角色手动清单保存到独立 IndexedDB，事务提交后才确认保存成功。 */
import { parseTaskProgress } from '../model/task-progress';
import type { TaskProgress } from '../model/task-progress';

/** 打开清单数据库。@returns 数据库连接，失败拒绝任务，不修改旧数据。 */
function openProgress(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    /** request 仅创建自己的角色表，不迁移或清除账号资产库。 */
    const request = indexedDB.open('zaiji-workbench', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('roles');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('任务记录数据库无法打开。'));
    request.onblocked = () => reject(new Error('任务记录数据库被其他窗口占用。'));
  });
}

/** 执行单角色事务。@param key 稳定角色身份。@param progress 需要保存的记录，省略表示读取。@returns 原始读取值，失败不报告成功。 */
async function transact(key: string, progress?: TaskProgress): Promise<unknown> {
  if (!key.trim()) throw new Error('缺少角色身份，无法保存任务。');
  /** db 只在当前事务使用，结束或中止时关闭。 */
  const db = await openProgress();
  return new Promise((resolve, reject) => {
    /** transaction、store、request 仅访问指定角色，避免跨角色覆盖。 */
    const transaction = db.transaction('roles', progress ? 'readwrite' : 'readonly');
    const store = transaction.objectStore('roles');
    const request = progress ? store.put(progress, key) : store.get(key);
    transaction.oncomplete = () => {
      db.close();
      resolve(request.result);
    };
    transaction.onabort = () => {
      db.close();
      reject(transaction.error ?? request.error ?? new Error('任务记录事务失败。'));
    };
    transaction.onerror = () => {
      /* 由事务中止统一报告。 */
    };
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
