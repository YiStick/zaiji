/** @file 提供「御魂分析」全板块报告的按账号 IndexedDB 持久化缓存服务，缺 IndexedDB 时降级到内存。 */
import { fullAnalysisCacheVersion } from './full-analysis-types';
import type { FullSoulAnalysisSnapshot } from './full-analysis-types';

/** 全板块分析统一缓存数据库与对象仓库配置。 */
const dbName = 'yys-helper-soul-analysis-full';
const dbVersion = 1;
const storeName = 'full_reports';
/** 最多保留的账号缓存数量（IndexedDB 持久上限与内存降级 LRU 上限），避免历史角色无限膨胀。 */
const maxAccountEntries = 30;
const maxMemoryEntries = 6;

/** IndexedDB 不可用时的内存降级缓存表。 */
const memoryFallback = new Map<string, FullSoulAnalysisSnapshot>();

/** 向内存降级缓存写入并按最近使用顺序淘汰超限旧角色快照。 */
function setMemoryFallback(snapshot: FullSoulAnalysisSnapshot): void {
  memoryFallback.delete(snapshot.accountKey);
  memoryFallback.set(snapshot.accountKey, snapshot);
  while (memoryFallback.size > maxMemoryEntries) {
    const oldestKey = memoryFallback.keys().next().value;
    if (oldestKey === undefined) break;
    memoryFallback.delete(oldestKey);
  }
}

/** 检查当前环境是否具备可用的 IndexedDB。@returns 是否可用。 */
function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined' && indexedDB !== null;
}

/** 打开并初始化全板块缓存数据库。@returns 数据库连接。 */
function openFullCacheDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    let blocked = false;
    const request = indexedDB.open(dbName, dbVersion);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(storeName)) {
        const store = db.createObjectStore(storeName, { keyPath: 'accountKey' });
        store.createIndex('computedAt', 'computedAt');
      }
    };
    request.onsuccess = () => {
      if (blocked) {
        request.result.close();
        return;
      }
      resolve(request.result);
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => {
      blocked = true;
      reject(new Error('御魂分析缓存数据库被其他窗口占用'));
    };
  });
}

/** 校验反序列化后的全板块缓存快照版本与核心字段完整性。 */
function isValidFullSnapshot(value: unknown): value is FullSoulAnalysisSnapshot {
  if (!value || typeof value !== 'object') return false;
  const item = value as Partial<FullSoulAnalysisSnapshot>;
  const buckets = item.globalUpgradeBuckets;
  const hasValidBuckets =
    Boolean(buckets) &&
    Array.isArray(buckets?.speed) &&
    Array.isArray(buckets?.pve) &&
    Array.isArray(buckets?.multiValid);
  return (
    item.version === fullAnalysisCacheVersion &&
    typeof item.accountKey === 'string' &&
    typeof item.computedAt === 'number' &&
    Boolean(item.speedReport) &&
    Boolean(item.pveResult) &&
    Boolean(item.radarReport) &&
    hasValidBuckets &&
    Array.isArray(item.globalUpgradeItems)
  );
}

/**
 * 按角色标识读取该账号上一次已完成的全板块御魂分析缓存（不触发任何主线程计算）。
 * @param accountKey 角色唯一标识。
 * @returns 命中的完整分析快照或 null。
 */
export async function readFullAnalysisCache(
  accountKey: string,
): Promise<FullSoulAnalysisSnapshot | null> {
  if (!accountKey || accountKey === 'none') return null;
  if (!hasIndexedDb()) {
    const mem = memoryFallback.get(accountKey);
    return mem && isValidFullSnapshot(mem) ? mem : null;
  }
  let db: IDBDatabase | null = null;
  try {
    db = await openFullCacheDb();
    const record = await new Promise<unknown>((resolve, reject) => {
      const tx = db!.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).get(accountKey);
      tx.oncomplete = () => resolve(req.result);
      tx.onabort = () => reject(tx.error ?? req.error);
      tx.onerror = () => {
        /* 交由事务中止统一处理。 */
      };
    });
    return isValidFullSnapshot(record) ? record : null;
  } catch {
    const mem = memoryFallback.get(accountKey);
    return mem && isValidFullSnapshot(mem) ? mem : null;
  } finally {
    db?.close();
  }
}

/**
 * 将完成的全板块御魂分析快照持久化写入 IndexedDB，并自动淘汰超限旧账号缓存。
 * @param snapshot 完整御魂分析报告快照。
 * @returns 是否成功持久化至 IndexedDB（降级至内存时返回 false）。
 */
export async function writeFullAnalysisCache(snapshot: FullSoulAnalysisSnapshot): Promise<boolean> {
  setMemoryFallback(snapshot);
  if (!hasIndexedDb()) return false;
  let db: IDBDatabase | null = null;
  try {
    db = await openFullCacheDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db!.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      store.put(snapshot);
      const listReq = store.index('computedAt').getAllKeys();
      listReq.onsuccess = () => {
        const keys = listReq.result;
        if (keys.length > maxAccountEntries) {
          const overflow = keys.length - maxAccountEntries;
          for (let i = 0; i < overflow; i++) store.delete(keys[i]);
        }
      };
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error ?? new Error('全板块分析缓存写入中止'));
      tx.onerror = () => {
        /* 交由事务中止统一处理。 */
      };
    });
    return true;
  } catch {
    return false;
  } finally {
    db?.close();
  }
}

/**
 * 清理指定角色或全部已保存的全板块御魂分析缓存。
 * @param accountKey 可选角色标识；不传时清空全部缓存。
 */
export async function clearFullAnalysisCache(accountKey?: string): Promise<void> {
  if (!accountKey) {
    memoryFallback.clear();
  } else {
    memoryFallback.delete(accountKey);
  }
  if (!hasIndexedDb()) return;
  let db: IDBDatabase | null = null;
  try {
    db = await openFullCacheDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db!.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      if (accountKey) store.delete(accountKey);
      else store.clear();
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error ?? new Error('全板块分析缓存清理中止'));
      tx.onerror = () => {
        /* 交由中止统一处理。 */
      };
    });
  } catch {
    /* 清理失败不影响业务主流程。 */
  } finally {
    db?.close();
  }
}
