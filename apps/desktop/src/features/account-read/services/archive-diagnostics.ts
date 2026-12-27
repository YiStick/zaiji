/** @file 本地历史档案读写同构校验、保留配额过滤与不可自愈损坏记录隔离诊断（零静默删档 + 原始 JSON 安全导出）。 */
import { validateSnapshotFields } from '../../../shared/adapters/snapshot-schema-validator';
import type { AccountSnapshot } from '../../../shared/types/account-types';
import type { ArchiveRecord } from '../model/archive-model';

/** 本地 IndexedDB 中无法通过结构校验的已隔离损坏档案诊断条目（原记录保留在存储层不被静默删除）。 */
export interface CorruptedArchiveEntry {
  readonly index: number;
  readonly rawId: string | null;
  readonly reason: string;
  readonly rawEntry: unknown;
}

let isolatedCorruptedArchives: readonly CorruptedArchiveEntry[] = [];
const corruptedListeners = new Set<() => void>();

/** 读取最近一次 `loadArchives()` 检出的已隔离损坏档案列表。 */
export function getCorruptedArchives(): readonly CorruptedArchiveEntry[] {
  return isolatedCorruptedArchives;
}

/** 订阅已隔离损坏档案列表变更（供 React `useSyncExternalStore` 消费）。 */
export function subscribeCorruptedArchives(listener: () => void): () => void {
  corruptedListeners.add(listener);
  return () => corruptedListeners.delete(listener);
}

/** 将当前已隔离的损坏档案安全序列化为原始 JSON 备份文本（防循环引用与 `BigInt` 序列化崩溃）。 */
export function exportCorruptedArchivesJson(): string {
  const seen = new WeakSet<object>();
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      corruptedCount: isolatedCorruptedArchives.length,
      entries: isolatedCorruptedArchives,
    },
    (_key, val: unknown) => {
      if (typeof val === 'bigint') return `${val.toString()}n`;
      if (typeof val === 'object' && val !== null) {
        if (seen.has(val)) return '[Circular]';
        seen.add(val);
      }
      return val;
    },
    2,
  );
}

/** 触发浏览器端下载当前已隔离的原始损坏档案 JSON 备份文件。 */
export function downloadCorruptedArchivesBackup(): void {
  const blob = new Blob([exportCorruptedArchivesJson()], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `zaiji-corrupted-archives-${Date.now()}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** 读写共用的单一权威档案记录校验器：强制 `id` / `accountKey` / `savedAt` 非空白且 `snapshot` 通过深度结构校验。 */
export function parseValidArchiveRecord(entry: unknown): ArchiveRecord {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
    throw new Error('档案顶层记录不是对象。');
  }
  const rec = entry as Record<string, unknown>;
  if (
    typeof rec.id !== 'string' ||
    !rec.id.trim() ||
    typeof rec.accountKey !== 'string' ||
    !rec.accountKey.trim() ||
    typeof rec.savedAt !== 'string' ||
    !rec.savedAt.trim()
  ) {
    throw new Error('档案缺少有效的非空白 id / accountKey / savedAt。');
  }
  if (!rec.snapshot || typeof rec.snapshot !== 'object' || Array.isArray(rec.snapshot)) {
    throw new Error('档案 snapshot 字段不是对象。');
  }
  const cleanSnap = validateSnapshotFields(
    rec.snapshot as Record<string, unknown>,
  ) as AccountSnapshot;
  return {
    id: rec.id,
    accountKey: rec.accountKey,
    savedAt: rec.savedAt,
    snapshot: cleanSnap,
  };
}

/** 写前对拟落盘的档案执行与读盘 100% 同构的深度校验。 */
export function validateArchiveRecordForSave(record: ArchiveRecord): ArchiveRecord {
  return parseValidArchiveRecord(record);
}

/** 从 IndexedDB 原始查询结果中仅提取合法有效记录参与配额淘汰计算，既防缺 `savedAt` 崩溃又不误删隔离坏档或挤占有效配额。 */
export function filterValidArchivesForRetention(rawList: unknown): ArchiveRecord[] {
  if (!Array.isArray(rawList)) return [];
  const valid: ArchiveRecord[] = [];
  for (const item of rawList) {
    try {
      valid.push(parseValidArchiveRecord(item));
    } catch {
      /* 隔离坏档不参与常规配额排序淘汰，原位保留在 IndexedDB 供用户诊断导出。 */
    }
  }
  return valid;
}

/** 读后对 IndexedDB 原始条目执行同构校验分流，发布隔离坏档诊断列表并返回合规档案。 */
export function partitionLoadedArchives(rawList: readonly unknown[]): ArchiveRecord[] {
  const valid: ArchiveRecord[] = [];
  const corrupted: CorruptedArchiveEntry[] = [];
  for (let index = 0; index < rawList.length; index += 1) {
    const entry = rawList[index];
    const rec =
      entry && typeof entry === 'object' && !Array.isArray(entry)
        ? (entry as Record<string, unknown>)
        : null;
    const rawId = typeof rec?.id === 'string' && rec.id.trim() ? rec.id : null;
    try {
      valid.push(parseValidArchiveRecord(entry));
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      corrupted.push({ index, rawId, reason, rawEntry: entry });
    }
  }
  isolatedCorruptedArchives = corrupted;
  for (const listener of corruptedListeners) listener();
  return valid;
}
